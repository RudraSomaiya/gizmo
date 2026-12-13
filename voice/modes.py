"""Modes (Settings > Modes in Gizmo): start and end them by voice without asking the AI.

"start study mode", "let's begin valorant mode", "gaming time"   -> start
"I'm done studying", "exit this mode", "turn off gaming mode"    -> end
Gizmo itself does the work (POST /mode); this file only decides what was meant.
"""
import json
import os
import re

import httpx

import notch
from common import log
from settings import APP_DIR

MODES_FILE = os.path.join(APP_DIR, "modes.json")
_cache = {"mtime": None, "modes": []}

START = re.compile(
    r"\b(start|begin|activate|enable|turn on|switch on|switch to|switch into|go into|get into|enter|put me in|"
    r"let'?s|time for|time to|i want to|i'?m going to|launch)\b", re.I)
END = re.compile(
    r"\b(exit|end|stop|close|quit|finish|finished|turn off|switch off|disable|deactivate|leave|done|over|enough|"
    r"wrap up|wrapping up|cancel|shut)\b", re.I)
MODE_WORD = re.compile(r"\b(mode|routine)\b", re.I)
JUST_DONE = re.compile(r"^(ok(ay)?|alright|so)?\s*(i'?m|i am|we'?re|we are)\s+(done|finished|through)\b|"
                       r"\bthat'?s (it|enough) for (today|now|the day)\b", re.I)


def load():
    try:
        mtime = os.path.getmtime(MODES_FILE)
    except OSError:
        return []
    if mtime != _cache["mtime"]:
        try:
            with open(MODES_FILE, encoding="utf-8") as f:
                _cache["modes"] = [m for m in json.load(f) if isinstance(m, dict) and m.get("name")]
            _cache["mtime"] = mtime
        except (OSError, ValueError):
            return _cache["modes"]
    return _cache["modes"]


def _stem(word):
    w = re.sub(r"[^a-z0-9]", "", word.lower())
    for suffix, repl in (("ies", "y"), ("ied", "y"), ("ing", ""), ("ers", ""), ("er", ""), ("es", ""), ("s", "")):
        if len(w) > len(suffix) + 2 and w.endswith(suffix):
            w = w[: -len(suffix)] + repl
            break
    return w[:-1] if len(w) > 3 and w.endswith("e") else w


def _stems(text):
    return [s for s in (_stem(w) for w in text.split()) if s]


def _phrases(mode):
    name = re.sub(r"\bmode\b", "", mode["name"], flags=re.I).strip()
    out = [name] if name else []
    out += [a for a in mode.get("aliases") or [] if a.strip()]
    return [_stems(p) for p in out if _stems(p)]


def _contains(words, phrase):
    n = len(phrase)
    return any(words[i:i + n] == phrase for i in range(len(words) - n + 1))


def mentioned(text):
    """The mode the text names (longest name wins), or None."""
    words = _stems(text)
    best, best_len = None, 0
    for m in load():
        for p in _phrases(m):
            if len(p) > best_len and _contains(words, p):
                best, best_len = m, len(p)
    return best


def api(action, name=""):
    base, headers = notch._cfg()
    if not base:
        return None
    try:
        r = httpx.post(base + "/mode", json={"action": action, "name": name}, headers=headers, timeout=15)
        return r.json()
    except (httpx.HTTPError, ValueError) as e:
        log(f"mode {action} failed: {e}")
        return None


def match(text):
    """("start", name) / ("stop", "") for a mode command, else None."""
    if not load() or re.search(r"\b(timer|remind|alarm|stopwatch)\b", text, re.I):
        return None
    mode = mentioned(text)
    said_mode = bool(MODE_WORD.search(text))
    wants_end = bool(END.search(text))
    if wants_end and said_mode:
        return ("stop", "")
    if wants_end and mode:
        # "stop valorant" may mean the app: only end the mode if that mode is the one on.
        active = (api("status") or {}).get("active") or ""
        return ("stop", "") if active.lower() == mode["name"].lower() else None
    app_verb = re.match(r"^\s*(open|close|launch|run|play|search|show)\b", text, re.I)
    if mode and (said_mode or START.search(text) or (len(text.split()) <= 3 and not app_verb)):
        return ("start", mode["name"])
    if JUST_DONE.search(text):
        status = api("status") or {}
        if status.get("active"):
            return ("stop", "")
    return None


def run(action, name=""):
    out = api(action, name)
    if out is None:
        return "Gizmo isn't running, so I couldn't change the mode."
    return out.get("message") or "Done."
