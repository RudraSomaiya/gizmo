"""Voice settings: defaults, overridden by config/voice.json (created on first run)."""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
# Installed (a PyInstaller build inside Program Files): settings, logs and models live in the user's
# profile instead, since the install folder isn't writable. From source: next to the code, as before.
FROZEN = getattr(sys, "frozen", False)
# (Not under %LOCALAPPDATA%\Gizmo: a per-user install puts the app, and this engine, there.)
BASE = os.path.join(os.environ.get("LOCALAPPDATA", HERE), "GizmoVoice") if FROZEN else HERE
CONFIG_DIR = os.path.join(BASE, "config")
CONFIG_FILE = os.path.join(CONFIG_DIR, "voice.json")
_DEV_MODEL = r"D:\Programs\heynixi\models\whisper\faster-whisper-large-v3-turbo"
_DEV_CUDA = r"D:\Programs\heynixi\user-runtime\cuda"

DEFAULTS = {
    # The speech model: downloaded into the data folder on first use (engine.py), unless one is here.
    "whisper_model": _DEV_MODEL if not FROZEN and os.path.isdir(_DEV_MODEL)
    else os.path.join(BASE, "data", "models", "faster-whisper-large-v3-turbo"),
    # A folder with CUDA 12 / cuDNN 9 DLLs for the GPU. Optional: without it speech runs on the CPU.
    "cuda_dir": _DEV_CUDA if not FROZEN and os.path.isdir(_DEV_CUDA) else os.path.join(BASE, "data", "cuda"),
    "language": "en",
    "beam_size": 1,
    # Seconds without a request before the speech worker quits and frees ~700 MB RAM
    # and ~1.6 GB GPU memory. 0 keeps it loaded.
    "stt_idle_exit_s": 600,
    # When the worker is still loading as you finish speaking: "wait" (stay local)
    # or "groq" (send that one clip to Groq's Whisper for a faster answer).
    "cold_start": "wait",
    "command_key": "right ctrl",
    "dictate_key": "right alt",
    # Microphone name (part of it is enough); "" uses the Windows default input.
    "mic": "",
    # Dictation: "clean" (rules only, instant) or "polished" (Groq tidies grammar/punctuation).
    "dictation_mode": "polished",
    # Ignore key holds shorter than this (a tap, or the key used in a shortcut).
    "min_hold_ms": 300,
    # Your words: what Whisper hears -> what you meant. Also used for app names.
    "aliases": {"brief": "brave", "breve": "brave", "cloud": "claude", "whisper flow": "wispr flow", "whisperflow": "wispr flow",
                "whisper blue": "wispr flow", "spare flow": "wispr flow", "valo": "valorant"},
    # Words Whisper should spell your way (names, jargon).
    "vocabulary": ["Groq", "Gizmo", "Claude", "Wispr Flow", "Brave", "Valorant"],
    # Spoken snippets: say "insert <name>" while dictating.
    "snippets": {},
    "groq_models": ["qwen/qwen3.8-27b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"],
    # Commands use a different model first, so they don't eat the per-minute budget that dictation,
    # writing and screen vision (all on Qwen) need. Each Groq model has its own free-tier limit.
    "router_models": ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"],
    "vision_model": "qwen/qwen3.8-27b",
    "data_dir": os.path.join(BASE, "data"),
    "log_dir": os.path.join(BASE, "logs"),
}


def load_settings():
    s = dict(DEFAULTS)
    try:
        with open(CONFIG_FILE, encoding="utf-8") as f:
            s.update(json.load(f))
    except FileNotFoundError:
        os.makedirs(CONFIG_DIR, exist_ok=True)
        with open(CONFIG_FILE, "w", encoding="utf-8") as f:
            json.dump({k: v for k, v in DEFAULTS.items() if k not in ("data_dir", "log_dir")}, f, indent=2)
    except (OSError, ValueError):
        pass
    return s


def _app_dir():
    """Gizmo's data folder. It was renamed in 1.0.3; Gizmo copies the old one over on first start."""
    base = os.environ.get("APPDATA", "")
    new = os.path.join(base, "com.rudrasomaiya.gizmo")
    old = os.path.join(base, "com.kua8.nectar")
    return new if os.path.isdir(new) or not os.path.isdir(old) else old


APP_DIR = _app_dir()
NECTAR_SETTINGS = os.path.join(APP_DIR, "settings.json")
_nectar_cache = {"mtime": None, "data": {}}


def nectar_setting(key, default=None):
    """A value from Gizmo's settings.json (its Settings > Voice tab writes these). Re-read when it changes."""
    try:
        m = os.path.getmtime(NECTAR_SETTINGS)
        if m != _nectar_cache["mtime"]:
            with open(NECTAR_SETTINGS, encoding="utf-8") as f:
                _nectar_cache["data"] = json.load(f)
            _nectar_cache["mtime"] = m
    except (OSError, ValueError):
        return default
    v = _nectar_cache["data"].get(key)
    return default if v is None else v


def save_setting(key, value):
    """Change one setting in config/voice.json and in the running settings."""
    try:
        with open(CONFIG_FILE, encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        data = {}
    data[key] = value
    with open(CONFIG_FILE, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2)
    from common import S
    S[key] = value


# ---- Engine mode (chosen in Gizmo's first-run setup, Settings › Gizmo) ---------------------------
#   offline:  Whisper on this PC + an AI model on this PC (Ollama). Nothing leaves the PC.
#   balanced: Whisper on this PC + Groq for the AI (fast, free key).            <- the default
#   online:   Groq for both speech and AI. Smallest download, needs internet.
MODES = ("offline", "balanced", "online")


def engine_mode():
    m = nectar_setting("gizmo-engine-mode")
    if m in MODES:
        return m
    # Not chosen yet: without an NVIDIA card, speech on this PC takes 8 s or more per clip, so start
    # online (and don't download the 1.6 GB speech model). Setup recommends the same.
    from engine import has_nvidia
    return "balanced" if has_nvidia() else "online"


# ---- Speech language -------------------------------------------------------------------------
# Settings › Voice › Speech language ("gizmo-speech-language"):
#   "app"  (default) the language Gizmo's own text is in (Settings › General › Language)
#   "auto" let Whisper detect it on each clip
#   "en", "de", ...  always that language
APP_LANGUAGES = ("en", "de", "es", "fr", "pl", "tr", "ar")  # the languages Gizmo's text comes in


def _windows_language():
    """Two-letter code of the Windows display language, e.g. "de"."""
    try:
        import ctypes
        import locale
        return locale.windows_locale.get(ctypes.windll.kernel32.GetUserDefaultUILanguage(), "en")[:2].lower()
    except Exception:
        return "en"


def speech_language():
    """Language code for Whisper, or None to detect it."""
    choice = nectar_setting("gizmo-speech-language", "app") or "app"
    if choice == "auto":
        return None
    if choice != "app":
        return choice
    # Someone who set a language in voice.json by hand keeps it.
    from common import S
    if S.get("language") and S["language"] != "en":
        return S["language"]
    app = nectar_setting("nectar-language", "system") or "system"
    if app == "system":  # Gizmo follows Windows, as the settings window does
        app = _windows_language()
    return app if app in APP_LANGUAGES else "en"


def local_model():
    """The Ollama model used in the offline mode."""
    return nectar_setting("gizmo-local-model", "qwen2.5:7b") or "qwen2.5:7b"


def _cred_key():
    """The Groq key the setup saved in Windows Credential Manager (Rust keyring: target user.service)."""
    try:
        import win32cred
    except ImportError:
        return None
    for target in ("groq-key.gizmo", "gizmo.groq-key"):
        try:
            blob = win32cred.CredRead(target, win32cred.CRED_TYPE_GENERIC)["CredentialBlob"]
        except Exception:
            continue
        for enc in ("utf-16-le", "utf-8"):
            try:
                k = blob.decode(enc).strip("\x00 \r\n")
            except UnicodeDecodeError:
                continue
            if k.startswith("gsk_"):
                return k
    return None


def groq_key():
    k = _cred_key()
    if k:
        return k
    with open(os.path.join(CONFIG_DIR, "groq.key"), encoding="utf-8") as f:
        return f.read().strip()


def has_groq_key():
    try:
        return bool(groq_key())
    except OSError:
        return False
