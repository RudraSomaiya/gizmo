"""Client for stt_worker.py: starts it on demand, sends audio, gets text."""
import os
import subprocess
import sys
import threading
import time

import httpx
import numpy as np
import psutil

from common import S, data_path, log
from settings import speech_language

HERE = os.path.dirname(os.path.abspath(__file__))
PORT_FILE = data_path("stt.port")
PYW = os.path.join(os.path.dirname(sys.executable), "pythonw.exe")
# Named copy of pythonw (make_exe.py), so Task Manager shows "Gizmo speech engine" instead of "Python".
SPEECH_EXE = os.path.join(HERE, ".venv", "gizmo", "GizmoSpeech.exe")
_lock = threading.Lock()
_proc = None


def _base():
    try:
        with open(PORT_FILE) as f:
            return f"http://127.0.0.1:{int(f.read().strip())}"
    except (OSError, ValueError):
        return None


def _alive():
    base = _base()
    if not base:
        return False
    try:
        return httpx.get(base + "/health", timeout=0.5).status_code == 200
    except httpx.HTTPError:
        return False


GROQ_STT = "https://api.groq.com/openai/v1/audio/transcriptions"


def _online_mode():
    from settings import engine_mode
    return engine_mode() == "online"


def _groq(pcm: np.ndarray, prompt="") -> str:
    """Online mode: Groq's hosted Whisper (large-v3-turbo). The audio goes to api.groq.com only."""
    import io
    import wave
    from settings import groq_key
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(16000)
        w.writeframes((np.clip(pcm, -1, 1) * 32767).astype(np.int16).tobytes())
    data = {"model": "whisper-large-v3-turbo", "response_format": "json", "temperature": "0"}
    lang = speech_language()
    if lang:
        data["language"] = lang
    if prompt:
        data["prompt"] = prompt[:800]
    t = time.perf_counter()
    r = httpx.post(GROQ_STT, headers={"Authorization": f"Bearer {groq_key()}"}, data=data,
                   files={"file": ("speech.wav", buf.getvalue(), "audio/wav")}, timeout=30)
    if r.status_code != 200:
        raise RuntimeError(f"Groq speech failed ({r.status_code})")
    log(f"stt groq {round((time.perf_counter() - t) * 1000)}ms")
    return r.json().get("text", "").strip()


def ensure_started():
    """Start the worker if it isn't running. Returns immediately; the model loads in the background."""
    global _proc
    if _online_mode():  # speech goes to Groq: no local worker, no GPU memory
        return
    with _lock:
        # A worker we started is still running: it may still be loading (no /health yet). Starting
        # another here (each tap of a double tap calls this) loads the model twice and fills the GPU.
        if _proc is not None and _proc.poll() is None:
            return
        if _alive():
            return
        try:
            os.remove(PORT_FILE)
        except FileNotFoundError:
            pass
        if getattr(sys, "frozen", False):  # installed: the same GizmoVoice.exe runs the worker
            cmd = [sys.executable, "--stt-worker"]
        else:
            exe = next((e for e in (SPEECH_EXE, PYW) if os.path.exists(e)), sys.executable)
            cmd = [exe, os.path.join(HERE, "stt_worker.py")]
        _proc = subprocess.Popen(cmd, cwd=HERE, creationflags=subprocess.CREATE_NO_WINDOW)
        log(f"stt worker started (pid {_proc.pid})")


def transcribe_partial(pcm: np.ndarray, prompt="") -> str:
    """Quick pass over the audio so far, for the live transcript. '' on any problem, or if the model
    is busy (the worker turns a live pass away rather than queue it ahead of the final text)."""
    if _online_mode():  # no live words online: one request per clip keeps within Groq's limits
        return ""
    base = _base()
    if not base:
        return ""
    try:
        r = httpx.post(base + "/transcribe", content=pcm.astype(np.float32).tobytes(),
                       params={"language": speech_language() or "", "prompt": prompt, "partial": "1"}, timeout=4)
        return r.json().get("text", "") if r.status_code == 200 else ""
    except (httpx.HTTPError, ValueError):
        return ""


def transcribe(pcm: np.ndarray, prompt="") -> str:
    if _online_mode():
        return _groq(pcm, prompt)
    ensure_started()
    deadline = time.time() + 30
    while not _base() and time.time() < deadline:
        time.sleep(0.05)
    base = _base()
    if not base:
        raise RuntimeError("speech worker didn't start")
    for attempt in range(2):
        try:
            r = httpx.post(base + "/transcribe", content=pcm.astype(np.float32).tobytes(),
                           params={"language": speech_language() or "", "prompt": prompt}, timeout=90)
            r.raise_for_status()
            return r.json()["text"]
        except httpx.HTTPError as e:
            if attempt:
                raise RuntimeError(f"speech worker failed: {e}")
            log(f"stt retry after {e}")
            time.sleep(0.6)  # let a crashed worker exit first
            ensure_started()
            deadline = time.time() + 30
            while not _base() and time.time() < deadline:
                time.sleep(0.05)
            base = _base() or base


def _health():
    if _online_mode():
        return {}
    base = _base()
    if not base:
        return {}
    try:
        return httpx.get(base + "/health", timeout=0.3).json()
    except (httpx.HTTPError, ValueError):
        return {}


def ready():
    """True when the worker is up and its model is loaded (cheap)."""
    return bool(_health().get("ready"))


def ready_on_gpu():
    """Loaded on the graphics card. Live transcripts only run then: on the processor one pass takes
    about as long as the whole clip (Whisper always works on a 30 s window), so they'd only slow it."""
    h = _health()
    return bool(h.get("ready")) and h.get("device") == "cuda"


def worker_ram_mb():
    """RAM of the real worker process (the venv python.exe is a launcher with a child)."""
    total = 0
    for p in psutil.process_iter(["cmdline"]):
        try:
            if any("stt_worker.py" in c for c in (p.info["cmdline"] or [])):
                total = max(total, p.memory_info().rss)
        except (psutil.Error, TypeError):
            pass
    return round(total / 2**20)
