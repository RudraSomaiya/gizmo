"""Keeps the engine mode chosen in setup ready to use, and tells Gizmo how it stands.

- Local speech (offline / balanced): makes sure the Whisper model is on disk; downloads it
  (~1.6 GB, from Hugging Face) into voice/data/models the first time, with progress in the notch.
- Offline AI: makes sure Ollama has the chosen model; pulls it (a few GB) with progress.
- Sends {"kind": "engine-status", ...} to Gizmo when anything changes, for the setup page.
"""
import json
import os
import threading
import time

import httpx

from common import S, data_path, log
import notch
import progress
from settings import engine_mode, has_groq_key, local_model, nectar_setting, save_setting

CUBLAS = ("nvidia-cublas-cu12", "12.6.4.1")  # NVIDIA's GPU maths library, as published on PyPI
CUBLAS_DLLS = ("cublas64_12.dll", "cublasLt64_12.dll")
WHISPER_REPO = "large-v3-turbo"
WHISPER_BYTES = 1_620_000_000
OLLAMA = "http://127.0.0.1:11434"
_busy = set()  # downloads running


def _whisper_ok():
    path = S.get("whisper_model") or ""
    return os.path.isfile(os.path.join(path, "model.bin"))


def _folder_size(path):
    total = 0
    for root, _, files in os.walk(path):
        for f in files:
            try:
                total += os.path.getsize(os.path.join(root, f))
            except OSError:
                pass
    return total


def _get_whisper():
    target = data_path(os.path.join("models", "faster-whisper-large-v3-turbo"))
    os.makedirs(target, exist_ok=True)
    done = threading.Event()

    def report():
        while not done.wait(1.0):
            ratio = min(0.99, _folder_size(target) / WHISPER_BYTES)
            progress.extra["whisper"] = {"id": "gizmo-whisper", "kind": "download", "label": "Gizmo speech model",
                                         "ratio": ratio, "detail": f"{ratio:.0%}"}

    threading.Thread(target=report, daemon=True).start()
    try:
        from faster_whisper.utils import download_model
        log("engine: downloading the Whisper model")
        download_model(WHISPER_REPO, output_dir=target)
        save_setting("whisper_model", target)
        log("engine: Whisper model ready")
    except Exception as e:
        log(f"engine: Whisper download failed: {e.__class__.__name__}: {e}")
    finally:
        done.set()
        progress.extra.pop("whisper", None)


# ---- GPU libraries --------------------------------------------------------------------------
# faster-whisper ships cuDNN but not cuBLAS. Without cublas64_12.dll an NVIDIA card can't be used and
# speech falls back to the (much slower) CPU. Most people don't have the CUDA toolkit, so Gizmo
# fetches the two DLLs itself: NVIDIA's official wheel from PyPI, checked against PyPI's SHA-256.

def _nvidia_gpu():
    try:
        import pythoncom
        import win32com.client
        pythoncom.CoInitialize()
        rows = win32com.client.GetObject("winmgmts:").ExecQuery(
            "select ConfigManagerErrorCode from Win32_VideoController where Name like '%NVIDIA%'")
        return any(r.ConfigManagerErrorCode == 0 for r in rows)
    except Exception:
        return False


_gpu = {}


def has_nvidia():
    """Asked once per run (a WMI query)."""
    if "v" not in _gpu:
        _gpu["v"] = _nvidia_gpu()
    return _gpu["v"]


def _cuda_dir():
    return data_path("cuda")


def _cublas_ok():
    """cuBLAS findable: in our folder, the configured folder, or anywhere on PATH (a CUDA install)."""
    import ctypes.util
    for folder in {S.get("cuda_dir") or "", _cuda_dir()}:
        if folder and all(os.path.isfile(os.path.join(folder, d)) for d in CUBLAS_DLLS):
            return True
    return all(ctypes.util.find_library(d[:-4]) for d in CUBLAS_DLLS)


def _get_cublas():
    import hashlib
    import zipfile
    name, version = CUBLAS
    meta = httpx.get(f"https://pypi.org/pypi/{name}/{version}/json", timeout=20).json()
    wheel = next(f for f in meta["urls"] if f["filename"].endswith("win_amd64.whl"))
    target = _cuda_dir()
    os.makedirs(target, exist_ok=True)
    tmp = os.path.join(target, "cublas.whl.part")
    total, got, sha = wheel["size"], 0, hashlib.sha256()
    log(f"engine: downloading NVIDIA cuBLAS {version} ({total // 2**20} MB) for the GPU")
    try:
        with httpx.stream("GET", wheel["url"], timeout=60, follow_redirects=True) as r, open(tmp, "wb") as f:
            r.raise_for_status()
            for chunk in r.iter_bytes(1 << 20):
                f.write(chunk)
                sha.update(chunk)
                got += len(chunk)
                progress.extra["cublas"] = {"id": "gizmo-cublas", "kind": "download", "label": "GPU speech support",
                                            "ratio": min(0.99, got / total), "detail": f"{got / total:.0%}"}
        if sha.hexdigest() != wheel["digests"]["sha256"]:
            raise RuntimeError("checksum mismatch")
        with zipfile.ZipFile(tmp) as z:
            for member in z.namelist():
                base = os.path.basename(member)
                if base.lower().endswith(".dll") and "/bin/" in member.replace("\\", "/"):
                    with z.open(member) as src, open(os.path.join(target, base), "wb") as dst:
                        dst.write(src.read())
        if S.get("cuda_dir") != target:
            save_setting("cuda_dir", target)
        log("engine: GPU speech support ready (takes effect when the speech worker next starts)")
        _restart_worker()
    except Exception as e:
        log(f"engine: cuBLAS download failed: {e.__class__.__name__}: {e}")
    finally:
        progress.extra.pop("cublas", None)
        try:
            os.remove(tmp)
        except OSError:
            pass


def _restart_worker():
    """A worker running on the CPU picks the GPU up when it starts again: ask it to quit while idle."""
    try:
        import stt
        base = stt._base()
        if base:
            httpx.post(base + "/quit", timeout=2)
    except Exception:
        pass


def _ollama_models():
    try:
        r = httpx.get(OLLAMA + "/api/tags", timeout=1.0)
        return [m["name"] for m in r.json().get("models", [])] if r.status_code == 200 else None
    except (httpx.HTTPError, ValueError):
        return None


def _has_model(models, name):
    want = name if ":" in name else name + ":latest"
    return any(m == want or m == name for m in models)


def _pull(name):
    log(f"engine: pulling {name} into Ollama")
    try:
        with httpx.stream("POST", OLLAMA + "/api/pull", json={"model": name, "stream": True}, timeout=None) as r:
            for line in r.iter_lines():
                try:
                    d = json.loads(line)
                except ValueError:
                    continue
                total, got = d.get("total") or 0, d.get("completed") or 0
                progress.extra["ollama"] = {"id": "gizmo-ollama", "kind": "download", "label": f"Gizmo AI model ({name})",
                                            "ratio": got / total if total else None, "detail": d.get("status", "")}
        log(f"engine: {name} ready")
    except httpx.HTTPError as e:
        log(f"engine: pulling {name} failed: {e}")
    finally:
        progress.extra.pop("ollama", None)


def _run(key, fn, *args):
    if key in _busy:
        return
    _busy.add(key)

    def go():
        try:
            fn(*args)
        finally:
            _busy.discard(key)

    threading.Thread(target=go, daemon=True).start()


def status():
    mode = engine_mode()
    models = _ollama_models()
    return {
        "kind": "engine-status",
        "mode": mode,
        "whisper": "ready" if _whisper_ok() else "downloading" if "whisper" in _busy else "missing",
        "gpu_libs": "downloading" if "cublas" in _busy else "ready" if _cublas_ok() else "missing",
        "nvidia": has_nvidia(),
        "groq_key": has_groq_key(),
        "ollama": "missing" if models is None else "running",
        "local_model": local_model(),
        "local_model_ready": bool(models) and _has_model(models, local_model()),
        "pulling": "ollama" in _busy,
    }


def loop():
    last, sent_at = None, 0.0
    while True:
        try:
            mode = engine_mode()
            # Only fetch big models once setup is finished (or the mode was chosen there).
            chosen = nectar_setting("gizmo-setup-done", "false") == "true" or nectar_setting("gizmo-engine-mode") is not None
            if chosen and mode in ("offline", "balanced") and not _whisper_ok():
                _run("whisper", _get_whisper)
            if chosen and mode in ("offline", "balanced") and has_nvidia() and not _cublas_ok():
                _run("cublas", _get_cublas)
            if chosen and mode == "offline":
                models = _ollama_models()
                if models is not None and not _has_model(models, local_model()):
                    _run("ollama", _pull, local_model())
            st = status()
            # On change, and every 10 s for a Settings window opened later.
            if st != last or time.time() - sent_at > 10:
                notch._send(st)
                last, sent_at = st, time.time()
        except Exception as e:  # never take voice down
            log(f"engine: {e.__class__.__name__}: {e}")
        time.sleep(3)


def start():
    threading.Thread(target=loop, daemon=True).start()
