"""Entry point of the installed voice engine (GizmoVoice.exe, built with PyInstaller).

  GizmoVoice.exe [--parent PID]   the voice engine; quits when process PID (Gizmo) exits
  GizmoVoice.exe --stt-worker     the speech-to-text worker the engine starts on demand

From source, run core.py instead (start-voice.vbs does).
"""
import os
import sys
import threading
import time


def _watch_parent(pid):
    """Gizmo started us: when it exits, so do we (and the speech worker with us)."""
    import psutil
    while psutil.pid_exists(pid):
        time.sleep(3)
    try:
        import stt
        base = stt._base()
        if base:
            import httpx
            httpx.post(base + "/quit", timeout=1)
    except Exception:
        pass
    os._exit(0)


def main():
    if "--stt-worker" in sys.argv:
        import stt_worker
        stt_worker.main()
        return
    if "--parent" in sys.argv:
        i = sys.argv.index("--parent")
        try:
            pid = int(sys.argv[i + 1])
            del sys.argv[i:i + 2]
            threading.Thread(target=_watch_parent, args=(pid,), daemon=True).start()
        except (IndexError, ValueError):
            del sys.argv[i]
    import core
    core.main()


if __name__ == "__main__":
    main()
