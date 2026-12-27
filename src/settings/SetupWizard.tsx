import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, ArrowRight, Check, Cloud, Download, ExternalLink, KeyRound, Loader2, Mic, Music, PanelTop, Shield, Sparkles, Timer, Zap } from "lucide-react";

/** How Gizmo listens and thinks. Read by voice/settings.py (engine_mode). */
type Mode = "offline" | "balanced" | "online";

interface EngineStatus {
  mode: Mode;
  whisper: "ready" | "downloading" | "missing";
  groq_key: boolean;
  ollama: "missing" | "running";
  local_model: string;
  local_model_ready: boolean;
  pulling: boolean;
  gpu_libs?: "ready" | "downloading" | "missing";
  nvidia?: boolean;
}

const MODES: { id: Mode; icon: typeof Shield; title: string; line: string; pros: string; needs: string }[] = [
  { id: "offline", icon: Shield, title: "Fully offline", line: "Speech and AI both run on this PC", pros: "Private. Works without internet.", needs: "A good graphics card, Ollama, and about 6 GB of downloads." },
  { id: "balanced", icon: Zap, title: "Balanced", line: "Speech on this PC, AI online through Groq", pros: "Fast and accurate. What most people want.", needs: "A free Groq key and a 1.6 GB speech model." },
  { id: "online", icon: Cloud, title: "All online", line: "Speech and AI both through Groq", pros: "Tiny install, runs on any PC.", needs: "A free Groq key and an internet connection." },
];

const LOCAL_MODELS = [
  { id: "qwen2.5:7b", label: "Qwen 2.5 7B", note: "Recommended · 4.7 GB · needs 8 GB of video memory" },
  { id: "llama3.2:3b", label: "Llama 3.2 3B", note: "Lighter · 2 GB · for smaller graphics cards" },
];

const STEPS = ["Welcome", "Engine", "Connect", "Voice keys", "Notch & dock", "Done"];
const SPRING = { type: "spring", stiffness: 420, damping: 32 } as const;

function save(key: string, value: string) {
  localStorage.setItem(key, value);
  invoke("save_setting", { key, value }).catch(() => {});
}

const link = (url: string) => () => { invoke("open_setup_link", { url }).catch(() => {}); };

function Pill({ ok, busy, children }: { ok?: boolean; busy?: boolean; children: React.ReactNode }) {
  return (
    <span className={`setup-pill${ok ? " ok" : ""}${busy ? " busy" : ""}`}>
      {busy ? <Loader2 size={11} className="spin" /> : ok ? <Check size={11} /> : null}
      {children}
    </span>
  );
}

export function SetupWizard({ onClose }: { onClose: () => void }) {
  const [step, setStep] = useState(0);
  const [dir, setDir] = useState(1);
  const [mode, setMode] = useState<Mode>(() => (localStorage.getItem("gizmo-engine-mode") as Mode) || "balanced");
  const [status, setStatus] = useState<EngineStatus | null>(null);
  const [hasKey, setHasKey] = useState(false);
  const [key, setKey] = useState("");
  const [keyState, setKeyState] = useState<"idle" | "checking" | "bad">("idle");
  const [ollama, setOllama] = useState<{ installed: boolean; running: boolean; models: string[] } | null>(null);
  const [localModel, setLocalModel] = useState(() => localStorage.getItem("gizmo-local-model") || "qwen2.5:7b");

  useEffect(() => {
    invoke<boolean>("has_groq_key").then(setHasKey).catch(() => {});
    const un = listen<EngineStatus & { kind?: string }>("voice-event", (e) => {
      if (e.payload?.kind === "engine-status") {
        setStatus(e.payload);
        // No NVIDIA card and no choice made yet: start on All online, as the voice engine does.
        if (e.payload.nvidia === false && !localStorage.getItem("gizmo-engine-mode")) setMode("online");
        if (e.payload.groq_key) setHasKey(true);  // a key in the old config file counts too
      }
    });
    return () => { un.then((f) => f()); };
  }, []);

  const refreshOllama = () => invoke<typeof ollama>("ollama_status").then(setOllama).catch(() => {});
  useEffect(() => { if (step === 2 && mode === "offline") refreshOllama(); }, [step, mode]);
  useEffect(() => { invoke("set_window_keyboard_focus", { enabled: true }).catch(() => {}); return () => { invoke("set_window_keyboard_focus", { enabled: false }).catch(() => {}); }; }, []);

  const go = (to: number) => { setDir(to > step ? 1 : -1); setStep(Math.max(0, Math.min(STEPS.length - 1, to))); };
  const pickMode = (m: Mode) => { setMode(m); save("gizmo-engine-mode", m); };
  const pickModel = (m: string) => { setLocalModel(m); save("gizmo-local-model", m); };
  const finish = () => { save("gizmo-engine-mode", mode); save("gizmo-setup-done", "true"); onClose(); };

  const saveKey = async () => {
    setKeyState("checking");
    const ok = await invoke<boolean>("check_groq_key", { key }).catch(() => false);
    if (!ok) { setKeyState("bad"); return; }
    await invoke("set_groq_key", { key }).catch(() => {});
    setHasKey(true);
    setKey("");
    setKeyState("idle");
  };

  // Speech on the processor takes 8 s or more per clip, so without an NVIDIA card All online is the pick.
  const recommended: Mode = status?.nvidia === false ? "online" : "balanced";
  const needsKey = mode !== "offline";
  const needsWhisper = mode !== "online";
  const connectReady = (!needsKey || hasKey) && (mode !== "offline" || !!ollama?.running);

  const body = [
    // 0 · Welcome
    <div className="setup-center" key="welcome">
      <motion.img src="/gizmo.png" className="setup-logo" alt="" initial={{ scale: 0.4, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 300, damping: 14 }} />
      <h1>Hi, I'm Gizmo</h1>
      <p className="setup-sub">A voice assistant, a smarter notch and a dock for Windows. Two minutes to set up.</p>
      <div className="setup-chips">
        <span><Mic size={13} /> Talk to your PC</span>
        <span><Sparkles size={13} /> Type with your voice</span>
        <span><PanelTop size={13} /> Notch and dock</span>
      </div>
    </div>,

    // 1 · Engine
    <div key="engine">
      <h2>How should Gizmo listen and think?</h2>
      <p className="setup-sub">You can change this later in Settings › Gizmo.</p>
      {status?.nvidia === false && mode !== "online" && (
        <p className="setup-tip setup-warn">No NVIDIA graphics card found, so speech on this PC would run on the processor and take 8 seconds or more each time you talk. All online is much faster here.</p>
      )}
      <div className="setup-modes">
        {MODES.map(({ id, icon: Icon, title, line, pros, needs }) => (
          <motion.button key={id} className={`setup-mode${mode === id ? " active" : ""}`} onClick={() => pickMode(id)} whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }} transition={SPRING}>
            <span className="setup-mode-icon"><Icon size={18} /></span>
            <span className="setup-mode-text">
              <b>{title}{id === recommended && <em>Recommended</em>}</b>
              <span>{line}</span>
              <small>{pros} Needs: {needs}</small>
            </span>
            <span className="setup-radio">{mode === id && <motion.span layoutId="setup-radio-dot" className="setup-radio-dot" transition={SPRING} />}</span>
          </motion.button>
        ))}
      </div>
    </div>,

    // 2 · Connect
    <div key="connect" className="setup-connect">
      <h2>Get {mode === "offline" ? "the local models" : "connected"}</h2>
      {needsKey && (
        <section className="setup-box">
          <div className="setup-box-head"><KeyRound size={15} /><b>Groq key</b>{hasKey && <Pill ok>Saved</Pill>}</div>
          <p>Groq runs the AI{mode === "online" ? " and the speech" : ""} for free. Make a key, then paste it here. It's kept in Windows Credential Manager.</p>
          <div className="setup-row">
            <input
              type="password"
              placeholder={hasKey ? "Paste a new key to replace it" : "gsk_..."}
              value={key}
              onChange={(e) => { setKey(e.target.value); setKeyState("idle"); }}
              onKeyDown={(e) => { if (e.key === "Enter" && key.trim()) saveKey(); }}
              spellCheck={false}
            />
            <button className="setup-btn primary" disabled={!key.trim() || keyState === "checking"} onClick={saveKey}>
              {keyState === "checking" ? <Loader2 size={13} className="spin" /> : "Save"}
            </button>
          </div>
          {keyState === "bad" && <span className="setup-error">That key didn't work. Check you copied all of it.</span>}
          <button className="setup-link" onClick={link("https://console.groq.com/keys")}>Get a free key <ExternalLink size={11} /></button>
        </section>
      )}
      {mode === "offline" && (
        <section className="setup-box">
          <div className="setup-box-head"><Shield size={15} /><b>Ollama</b>{ollama?.running ? <Pill ok>Running</Pill> : ollama?.installed ? <Pill>Not running</Pill> : <Pill>Not installed</Pill>}</div>
          <p>Ollama runs the AI model on this PC. {ollama?.running ? "Pick a model; Gizmo downloads it and shows the progress in the notch." : "Install it, open it once, then check again."}</p>
          {ollama?.running ? (
            <div className="setup-models">
              {LOCAL_MODELS.map((m) => (
                <button key={m.id} className={`setup-model${localModel === m.id ? " active" : ""}`} onClick={() => pickModel(m.id)}>
                  <b>{m.label}</b><small>{m.note}</small>
                  {ollama.models.some((x) => x === m.id) && <Pill ok>Ready</Pill>}
                </button>
              ))}
            </div>
          ) : (
            <div className="setup-row">
              <button className="setup-btn" onClick={link("https://ollama.com/download/windows")}>Download Ollama <ExternalLink size={11} /></button>
              <button className="setup-btn" onClick={refreshOllama}>Check again</button>
            </div>
          )}
        </section>
      )}
      {needsWhisper && (
        <section className="setup-box">
          <div className="setup-box-head"><Download size={15} /><b>Speech model</b>
            {status?.whisper === "ready" ? <Pill ok>Ready</Pill> : status?.whisper === "downloading" ? <Pill busy>Downloading</Pill> : <Pill>Downloads next</Pill>}
          </div>
          <p>Whisper turns your voice into text on this PC (1.6 GB, once). The download shows as a bar in the notch.</p>
          {status?.nvidia && (
            <div className="setup-box-head setup-sub-head">
              <span>GPU support for your NVIDIA card</span>
              {status.gpu_libs === "ready" ? <Pill ok>Ready</Pill> : status.gpu_libs === "downloading" ? <Pill busy>Downloading</Pill> : <Pill>Downloads next</Pill>}
            </div>
          )}
        </section>
      )}
    </div>,

    // 3 · Voice keys
    <div key="keys">
      <h2>Hold a key and talk</h2>
      <div className="setup-keys">
        <div className="setup-key-card">
          <motion.kbd animate={{ y: [0, 3, 0] }} transition={{ repeat: Infinity, duration: 1.6, repeatDelay: 0.8 }}>Right Ctrl</motion.kbd>
          <b>Commands</b>
          <span>"Open Spotify" · "Set a timer for 10 minutes" · "Remind me in 20 minutes to check the oven"</span>
        </div>
        <div className="setup-key-card">
          <motion.kbd animate={{ y: [0, 3, 0] }} transition={{ repeat: Infinity, duration: 1.6, repeatDelay: 0.8, delay: 0.8 }}>Right Alt</motion.kbd>
          <b>Dictation</b>
          <span>Talk and Gizmo types for you, in any app, with punctuation.</span>
        </div>
      </div>
      <p className="setup-tip"><Sparkles size={13} /> Double-tap either key to keep listening hands-free. Tap it again to stop.</p>
    </div>,

    // 4 · Notch & dock
    <div key="notch">
      <h2>What lives in the notch and dock</h2>
      <div className="setup-tiles">
        <div><Timer size={16} /><b>Timers</b><span>A ring bubble beside the notch. Hover it for the numbers.</span></div>
        <div><Download size={16} /><b>Live progress</b><span>Downloads, copies and installs show a bar in the notch.</span></div>
        <div><Music size={16} /><b>Music and lyrics</b><span>Open the player and press the mic for synced lyrics.</span></div>
        <div><PanelTop size={16} /><b>Dock</b><span>Icons grow under the pointer, like on a Mac.</span></div>
      </div>
      <button className="setup-btn" onClick={() => emit("start-tour").catch(() => {})}>Show me around the notch</button>
    </div>,

    // 5 · Done
    <div className="setup-center" key="done">
      <motion.div className="setup-done" initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 380, damping: 12 }}><Check size={30} strokeWidth={3} /></motion.div>
      <h1>You're all set</h1>
      <p className="setup-sub">Hold Right Ctrl and say "what can you do". You can open this guide again from Help in Settings.</p>
    </div>,
  ];

  return (
    <motion.div className="setup-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="setup-card">
        <div className="setup-top">
          <div className="setup-dots">
            {STEPS.map((s, i) => (
              <button key={s} title={s} className={`setup-dot${i === step ? " on" : i < step ? " past" : ""}`} onClick={() => go(i)} />
            ))}
          </div>
          <button className="setup-skip" onClick={finish}>{step === STEPS.length - 1 ? "" : "Skip"}</button>
        </div>

        <div className="setup-body">
          <AnimatePresence mode="wait" custom={dir} initial={false}>
            <motion.div
              key={step}
              className="setup-step"
              custom={dir}
              initial={{ opacity: 0, x: dir * 40 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: dir * -40 }}
              transition={SPRING}
            >
              {body[step]}
            </motion.div>
          </AnimatePresence>
        </div>

        <div className="setup-foot">
          {step > 0 ? <button className="setup-btn ghost" onClick={() => go(step - 1)}><ArrowLeft size={13} /> Back</button> : <span />}
          {step < STEPS.length - 1 ? (
            <motion.button className="setup-btn primary" whileTap={{ scale: 0.94 }} onClick={() => go(step + 1)}>
              {step === 0 ? "Let's set up" : step === 2 && !connectReady ? "Continue anyway" : "Next"} <ArrowRight size={13} />
            </motion.button>
          ) : (
            <motion.button className="setup-btn primary" whileTap={{ scale: 0.94 }} onClick={finish}>Start using Gizmo</motion.button>
          )}
        </div>
      </div>
    </motion.div>
  );
}
