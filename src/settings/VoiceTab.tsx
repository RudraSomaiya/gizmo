import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Mic, Sparkles, Timer, Bell, Keyboard, Gauge, Cpu, HelpCircle, Languages } from "lucide-react";
import { emit, listen } from "@tauri-apps/api/event";
import { SettingRow } from "./SettingRow";
import { Dropdown } from "./Dropdown";
import { SettingSection } from "./SettingSection";

/** Settings for Gizmo's voice engine (voice/core.py reads these keys from settings.json). */
function useStored(key: string, fallback: string, allowed: string[]) {
  const [value, setValue] = useState(() => {
    const saved = localStorage.getItem(key);
    return saved && allowed.includes(saved) ? saved : fallback;
  });
  const change = (next: string) => {
    setValue(next);
    localStorage.setItem(key, next);
    invoke("save_setting", { key, value: next }).catch(() => { });
  };
  return [value, change, setValue] as const;
}

/** Speech language choices (voice/settings.py speech_language). Names in their own language. */
const SPEECH_LANGUAGES = [
  { value: "app", label: "Same as Gizmo" },
  { value: "auto", label: "Detect each time" },
  { value: "en", label: "English" },
  { value: "hi", label: "हिन्दी" },
  { value: "de", label: "Deutsch" },
  { value: "es", label: "Español" },
  { value: "fr", label: "Français" },
  { value: "pl", label: "Polski" },
  { value: "tr", label: "Türkçe" },
  { value: "ar", label: "العربية" },
];

const MODES = ["raw", "clean", "polished"];
const IDLE = ["300", "600", "1800", "0"];

export function VoiceTab() {
  const [mode, setMode] = useStored("nectar-voice-dictation", "polished", MODES);
  const [idle, setIdle] = useStored("nectar-voice-idle", "600", IDLE);
  const [notify, setNotify] = useStored("nectar-voice-notifications", "true", ["true", "false"]);
  const [usage, setUsage] = useStored("nectar-voice-claude-usage", "false", ["true", "false"]);
  const [engine, setEngine, showEngine] = useStored("gizmo-engine-mode", "balanced", ["offline", "balanced", "online"]);
  const [speechLang, setSpeechLang] = useStored("gizmo-speech-language", "app", SPEECH_LANGUAGES.map((l) => l.value));

  // Nothing chosen yet: show the mode the voice engine picked (All online without an NVIDIA card).
  useEffect(() => {
    const un = listen<{ kind?: string; mode?: string }>("voice-event", (e) => {
      const m = e.payload?.mode;
      if (e.payload?.kind === "engine-status" && m && !localStorage.getItem("gizmo-engine-mode")) showEngine(m);
    });
    return () => { un.then((f) => f()); };
  }, []);

  return (
    <>
      <SettingSection id="voice-engine" title="Engine" defaultOpen>
      <SettingRow
        icon={Cpu}
        label="How Gizmo listens and thinks"
        desc={
          engine === "offline"
            ? "Fully offline: speech and AI both run on this PC (Ollama). Nothing leaves it."
            : engine === "online"
              ? "All online: speech and AI both go through Groq. Light on the PC, needs internet."
              : "Balanced: speech runs on this PC, the AI goes through Groq."
        }
      >
        <Dropdown
          value={engine}
          onChange={setEngine}
          options={[
            { value: "offline", label: "Fully offline" },
            { value: "balanced", label: "Balanced" },
            { value: "online", label: "All online" },
          ]}
        />
      </SettingRow>
      <SettingRow
        icon={Languages}
        label="Speech language"
        desc={
          speechLang === "app"
            ? "The language you speak in, same as Gizmo's own language (Settings › General)."
            : speechLang === "auto"
              ? "Gizmo works out the language each time. Short clips are sometimes guessed wrong."
              : "Gizmo always expects this language."
        }
      >
        <Dropdown value={speechLang} onChange={setSpeechLang} options={SPEECH_LANGUAGES} />
      </SettingRow>
      <SettingRow icon={HelpCircle} label="Setup and tutorial" desc="Groq key, local models, and a tour of the voice keys." action divider={false} onClick={() => emit("settings-navigate", "setup").catch(() => { })} />
      </SettingSection>
      <SettingSection id="voice-dictation" title="Dictation" defaultOpen>
      <SettingRow
        icon={Sparkles}
        label="Dictation style"
        desc={
          mode === "raw"
            ? "Raw: exactly what the speech model heard. Nothing is sent online."
            : mode === "clean"
              ? "Clean: removes um/uh, applies \"scratch that\" and spoken punctuation. Runs on this PC."
              : "Polished: Groq also fixes grammar, punctuation and misheard words. Falls back to raw when offline."
        }
      >
        <Dropdown
          value={mode}
          onChange={setMode}
          options={[
            { value: "raw", label: "Raw" },
            { value: "clean", label: "Clean" },
            { value: "polished", label: "Polished" },
          ]}
        />
      </SettingRow>
      <SettingRow icon={Keyboard} label="Keys" desc="Hold Right Alt to dictate, Right Ctrl for commands." divider={false}>
        <span className="setting-desc">Right Alt · Right Ctrl</span>
      </SettingRow>

      </SettingSection>
      <SettingSection id="voice-model" title="Speech model" defaultOpen>
      <SettingRow
        icon={Timer}
        label="Unload when idle"
        desc="The speech model frees about 700 MB of RAM and its GPU memory after this long unused. The next use takes a few seconds to load."
      >
        <Dropdown
          value={idle}
          onChange={setIdle}
          options={[
            { value: "300", label: "5 min" },
            { value: "600", label: "10 min" },
            { value: "1800", label: "30 min" },
            { value: "0", label: "Never" },
          ]}
        />
      </SettingRow>
      <SettingRow icon={Mic} label="Microphone" desc="Voice uses the Windows default input unless you pick one: say “use the laptop mic” or “which mic are you using”." divider={false}>
        <span className="setting-desc">By voice</span>
      </SettingRow>

      </SettingSection>
      <SettingSection id="voice-notch" title="Notch" defaultOpen>
      <SettingRow
        icon={Bell}
        label="Show notifications"
        desc="Windows notifications (WhatsApp, Discord, Claude…) appear in the notch for a few seconds."
      >
        <Dropdown
          value={notify}
          onChange={setNotify}
          options={[
            { value: "true", label: "On" },
            { value: "false", label: "Off" },
          ]}
        />
      </SettingRow>
      <SettingRow
        icon={Gauge}
        label="Claude usage widget"
        desc="Fills the “Claude usage” status widget (add it under Notch › Widgets) with your 5-hour and weekly limits. It reads the sign-in Claude Code saved on this PC and asks only api.anthropic.com, every 5 minutes."
        divider={false}
      >
        <Dropdown
          value={usage}
          onChange={setUsage}
          options={[
            { value: "true", label: "On" },
            { value: "false", label: "Off" },
          ]}
        />
      </SettingRow>
      </SettingSection>
    </>
  );
}
