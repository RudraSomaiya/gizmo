# PyInstaller build of the voice engine for the installer: voice/dist/GizmoVoice/GizmoVoice.exe
#   cd voice && .venv\Scripts\pyinstaller gizmo-voice.spec --noconfirm
# The Gizmo installer ships the whole GizmoVoice folder (see src-tauri/tauri.release.conf.json).
from PyInstaller.utils.hooks import collect_all, collect_submodules

# Our own modules: several are imported lazily inside functions, so list them all.
OWN = ["answers", "appicon", "apps", "audio", "brain", "claude_usage", "common", "core", "cursor", "engine",
       "files", "inject", "llm", "notch", "notifications", "progress", "rules", "screen", "settings", "stt",
       "stt_worker", "system", "textops", "timers", "tools"]

datas, binaries, hidden = [], [], list(OWN)
for pkg in ("faster_whisper", "ctranslate2", "onnxruntime", "uiautomation", "sounddevice", "docx", "pptx",
            "openpyxl", "pymupdf", "screen_brightness_control", "pycaw", "comtypes", "rapidfuzz", "tokenizers", "av"):
    d, b, h = collect_all(pkg)
    datas += d
    binaries += b
    hidden += h
hidden += collect_submodules("win32com") + ["win32timezone", "pythoncom", "pywintypes", "tkinter"]

a = Analysis(
    ["gizmo_voice.py"],
    pathex=["."],
    binaries=binaries,
    datas=datas,
    hiddenimports=hidden,
    excludes=["matplotlib", "IPython", "pytest", "PyInstaller"],
    noarchive=False,
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="GizmoVoice",
    console=False,
    icon="../src-tauri/icons/icon.ico",
    version=None,
)
coll = COLLECT(exe, a.binaries, a.datas, strip=False, upx=False, name="GizmoVoice")
