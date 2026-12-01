"""Groq chat client: model fallback on rate limits/errors, tool calling, no reasoning text."""
import json
import time

import httpx

from common import S, log
from settings import engine_mode, groq_key, local_model

URL = "https://api.groq.com/openai/v1/chat/completions"
LOCAL_URL = "http://127.0.0.1:11434/v1/chat/completions"  # Ollama, for the offline mode
_cooldown = {}
_client = httpx.Client(timeout=45)


def _extra(model):
    if model.startswith("qwen/"):
        return {"reasoning_effort": "none"}
    if model.startswith("openai/gpt-oss"):
        return {"reasoning_effort": "low", "include_reasoning": False}
    return {}


def _local(messages, tools, temperature, max_tokens, json_mode):
    """Offline mode: the same request to the model running in Ollama on this PC."""
    model = local_model()
    body = {"model": model, "messages": messages, "temperature": temperature, "max_tokens": max_tokens}
    if tools:
        body["tools"] = tools
        body["tool_choice"] = "auto"
    if json_mode:
        body["response_format"] = {"type": "json_object"}
    t = time.perf_counter()
    try:
        r = httpx.post(LOCAL_URL, json=body, timeout=120)
    except httpx.HTTPError as e:
        raise RuntimeError(f"the local AI model isn't running (start Ollama): {e}")
    ms = round((time.perf_counter() - t) * 1000)
    if r.status_code != 200:
        log(f"llm local fail {model} {ms}ms {r.status_code} {r.text[:200]}")
        raise RuntimeError(f"local model error {r.status_code}")
    log(f"llm ok local {model} {ms}ms")
    return r.json()["choices"][0]["message"]


def chat(messages, tools=None, temperature=0.3, max_tokens=1024, models=None, json_mode=False):
    """Returns the assistant message dict ({'content', 'tool_calls'})."""
    if engine_mode() == "offline":
        return _local(messages, tools, temperature, max_tokens, json_mode)
    models = models or S["groq_models"]
    headers = {"Authorization": f"Bearer {groq_key()}"}
    last_err = None
    for model in models:
        if _cooldown.get(model, 0) > time.time():
            continue
        body = {"model": model, "messages": messages, "temperature": temperature,
                "max_completion_tokens": max_tokens, **_extra(model)}
        if tools:
            body["tools"] = tools
            body["tool_choice"] = "auto"
        if json_mode:
            body["response_format"] = {"type": "json_object"}
        t = time.perf_counter()
        try:
            r = _client.post(URL, json=body, headers=headers)
        except httpx.HTTPError as e:
            last_err = str(e)
            log(f"llm {model} network error: {e}")
            continue
        ms = round((time.perf_counter() - t) * 1000)
        if r.status_code == 200:
            data = r.json()
            u = data.get("usage", {})
            log(f"llm ok {model} {ms}ms in={u.get('prompt_tokens')} out={u.get('completion_tokens')}")
            return data["choices"][0]["message"]
        last_err = f"{r.status_code} {r.text[:200]}"
        log(f"llm fail {model} {ms}ms {last_err}")
        if r.status_code in (429, 500, 502, 503, 504):
            try:
                wait = float(r.headers.get("retry-after", 20))
            except ValueError:
                wait = 20
            _cooldown[model] = time.time() + min(wait, 60)
        elif r.status_code == 400 and tools and "tool" in r.text.lower():
            # Model produced a malformed tool call; the next model usually manages.
            continue
    raise RuntimeError(f"Groq unavailable ({last_err})")


_online = {"at": 0.0, "ok": True}


def online():
    """Can we reach the AI? Groq, or Ollama on this PC in the offline mode. (Quick TCP check, 15 s memo.)"""
    import socket
    if time.time() - _online["at"] < 15:
        return _online["ok"]
    host = ("127.0.0.1", 11434) if engine_mode() == "offline" else ("api.groq.com", 443)
    try:
        socket.create_connection(host, timeout=0.8).close()
        ok = True
    except OSError:
        ok = False
    _online.update(at=time.time(), ok=ok)
    return ok


def text(system, user, **kw):
    msg = chat([{"role": "system", "content": system}, {"role": "user", "content": user}], **kw)
    return (msg.get("content") or "").strip()


def parse_args(call):
    try:
        return json.loads(call["function"].get("arguments") or "{}")
    except ValueError:
        return {}
