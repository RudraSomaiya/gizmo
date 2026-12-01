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
