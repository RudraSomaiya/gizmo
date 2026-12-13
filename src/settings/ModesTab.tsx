import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { AnimatePresence, motion } from "framer-motion";
import {
  BellOff, ChevronLeft, Link2, Mic, Play, Plus, Search, Square, Sun, Timer, Trash2, Undo2,
  Volume2, X, XCircle, AppWindow,
} from "lucide-react";
import { SettingRow } from "./SettingRow";
import { SettingSection } from "./SettingSection";
import { Dropdown } from "./Dropdown";
import { MODE_ICONS, ModeIcon, modeLabel, type ActiveMode, type Mode, type ModeApp } from "../modeIcons";

type InstalledApp = { name: string; path: string; icon?: string | null; executable?: string | null; args?: string | null };

const SPRING = { type: "spring" as const, stiffness: 420, damping: 26 };

const blank = (name: string, icon: string, extra: Partial<Mode> = {}): Mode => ({
  id: `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
  name, icon, aliases: [], dnd: false, apps: [], links: [], closeApps: [],
  volume: null, brightness: null, endAfterMinutes: null, endCloseApps: false, endRevert: true,
  ...extra,
});

const TEMPLATES: { label: string; make: () => Mode }[] = [
  { label: "Study", make: () => blank("Study", "book", { dnd: true, aliases: ["studying", "study time"], endAfterMinutes: 120 }) },
  { label: "Gaming", make: () => blank("Gaming", "gamepad", { dnd: true, aliases: ["game", "gaming time"], volume: 70 }) },
  { label: "Work", make: () => blank("Work", "briefcase", { dnd: true, aliases: ["working", "focus"] }) },
  { label: "Workout", make: () => blank("Workout", "dumbbell", { aliases: ["gym", "exercise"], volume: 80 }) },
  { label: "Night", make: () => blank("Night", "moon", { dnd: true, aliases: ["sleep", "bedtime"], brightness: 20, volume: 20 }) },
];

const END_OPTIONS = [
  { value: "0", label: "Never" }, { value: "25", label: "25 min" }, { value: "45", label: "45 min" },
  { value: "60", label: "1 hour" }, { value: "90", label: "1.5 hours" }, { value: "120", label: "2 hours" },
  { value: "180", label: "3 hours" }, { value: "240", label: "4 hours" },
];

function summary(m: Mode) {
  const bits: string[] = [];
  if (m.dnd) bits.push("Do Not Disturb");
  if (m.apps.length) bits.push(`opens ${m.apps.length} app${m.apps.length > 1 ? "s" : ""}`);
  if (m.links.filter(Boolean).length) bits.push(`${m.links.filter(Boolean).length} link${m.links.filter(Boolean).length > 1 ? "s" : ""}`);
  if (m.closeApps.length) bits.push(`closes ${m.closeApps.length}`);
  if (m.volume != null) bits.push(`volume ${m.volume}%`);
  if (m.brightness != null) bits.push(`brightness ${m.brightness}%`);
  if (m.endAfterMinutes) bits.push(`ends after ${m.endAfterMinutes >= 60 ? `${+(m.endAfterMinutes / 60).toFixed(1)} h` : `${m.endAfterMinutes} min`}`);
  return bits.length ? bits.join(" · ") : "Does nothing yet: tap to set it up";
}

/** A settings row whose control sits underneath, lined up with the text. */
function ModeBlock({ icon: Icon, label, desc, children, divider = true, aside }: {
  icon: typeof Mic; label: string; desc: string; children?: React.ReactNode; divider?: boolean; aside?: React.ReactNode;
}) {
  return (
    <>
      <div className="setting-item mode-block">
        <div className="setting-icon-bg"><Icon size={14} strokeWidth={1.5} /></div>
        <div className="setting-info">
          <span className="setting-label">{label}</span>
          <span className="setting-desc">{desc}</span>
          {children && <div className="mode-block-body">{children}</div>}
        </div>
        {aside}
      </div>
      {divider && <div className="setting-divider" />}
    </>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="toggle-switch" onClick={(e) => e.stopPropagation()}>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
      <span className="slider"></span>
    </label>
  );
}

function AppIcon({ app, icons }: { app: ModeApp; icons: Record<string, string> }) {
  const src = icons[app.path];
  return src ? <img src={src} alt="" draggable={false} /> : <span className="mode-app-letter">{app.name.slice(0, 1).toUpperCase()}</span>;
}

function AppPicker({ apps, onPick, onClose }: { apps: InstalledApp[]; onPick: (a: InstalledApp) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); }, []);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return apps.filter((a) => !s || a.name.toLowerCase().includes(s)).slice(0, 60);
  }, [apps, q]);
  return (
    <motion.div className="mode-picker-scrim" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
      <motion.div
        className="mode-picker"
        initial={{ scale: 0.92, y: 14, opacity: 0 }}
        animate={{ scale: 1, y: 0, opacity: 1 }}
        exit={{ scale: 0.95, y: 8, opacity: 0 }}
        transition={SPRING}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mode-picker-search">
          <Search size={13} />
          <input ref={input} value={q} placeholder="Search apps" onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape") onClose(); if (e.key === "Enter" && list[0]) onPick(list[0]); }} />
          <button className="mode-icon-btn" onClick={onClose}><X size={13} /></button>
        </div>
        <div className="mode-picker-list">
          {apps.length === 0 && <div className="mode-picker-empty">Loading apps…</div>}
          {apps.length > 0 && list.length === 0 && <div className="mode-picker-empty">No app matches "{q}"</div>}
          {list.map((a) => (
            <button key={a.path} className="mode-picker-item" onClick={() => onPick(a)}>
              {a.icon ? <img src={a.icon} alt="" draggable={false} /> : <span className="mode-app-letter">{a.name.slice(0, 1)}</span>}
              <span>{a.name}</span>
            </button>
          ))}
        </div>
      </motion.div>
    </motion.div>
  );
}

function AppChips({ list, icons, onRemove, onAdd, addLabel }: {
  list: ModeApp[]; icons: Record<string, string>; onRemove: (i: number) => void; onAdd: () => void; addLabel: string;
}) {
  return (
    <div className="mode-chips">
      <AnimatePresence initial={false}>
        {list.map((a, i) => (
          <motion.span key={a.path} className="mode-chip" layout initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} transition={SPRING}>
            <AppIcon app={a} icons={icons} />
            <span className="mode-chip-name">{a.name}</span>
            <button onClick={() => onRemove(i)} aria-label={`Remove ${a.name}`}><X size={11} /></button>
          </motion.span>
        ))}
      </AnimatePresence>
      <motion.button layout className="mode-chip add" onClick={onAdd} whileTap={{ scale: 0.92 }}>
        <Plus size={12} /> {addLabel}
      </motion.button>
    </div>
  );
}

function Editor({ mode, active, apps, icons, onChange, onDelete, onBack, onStart, onEnd, needApps }: {
  mode: Mode; active: boolean; apps: InstalledApp[]; icons: Record<string, string>;
  onChange: (m: Mode) => void; onDelete: () => void; onBack: () => void; onStart: () => void; onEnd: () => void; needApps: () => void;
}) {
  const [picker, setPicker] = useState<null | "apps" | "closeApps">(null);
  const [aliasText, setAliasText] = useState(mode.aliases.join(", "));
  const [confirmDelete, setConfirmDelete] = useState(false);
  const set = (patch: Partial<Mode>) => onChange({ ...mode, ...patch });
  const toApp = (a: InstalledApp): ModeApp => ({ name: a.name, path: a.path, args: a.args ?? null, executable: a.executable ?? null });
  const openPicker = (which: "apps" | "closeApps") => { needApps(); setPicker(which); };
  const bare = mode.name.trim().replace(/\s*mode$/i, "") || "this";

  return (
    <div className="mode-editor">
      <div className="mode-editor-top">
        <button className="caldav-back" onClick={onBack}><ChevronLeft size={14} /> Modes</button>
        <motion.button className={`mode-run ${active ? "on" : ""}`} whileTap={{ scale: 0.93 }} onClick={active ? onEnd : onStart}>
          {active ? <><Square size={11} /> End mode</> : <><Play size={11} /> Start now</>}
        </motion.button>
      </div>

      <div className="mode-hero">
        <motion.div key={mode.icon} className="mode-hero-icon" initial={{ scale: 0.5, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: "spring", stiffness: 500, damping: 14 }}>
          <ModeIcon icon={mode.icon} size={22} />
        </motion.div>
        <input className="mode-name-input" value={mode.name} maxLength={28} placeholder="Mode name" onChange={(e) => set({ name: e.target.value })} />
      </div>

      <div className="mode-icon-grid">
        {Object.keys(MODE_ICONS).map((key) => (
          <motion.button key={key} className={`mode-icon-cell ${mode.icon === key ? "selected" : ""}`} whileHover={{ scale: 1.12 }} whileTap={{ scale: 0.88 }} transition={SPRING} onClick={() => set({ icon: key })}>
            <ModeIcon icon={key} size={15} />
          </motion.button>
        ))}
      </div>

      <SettingSection id="mode-voice" title="Voice" defaultOpen>
        <ModeBlock icon={Mic} label="Other names" desc={`Say "start ${bare.toLowerCase()} mode" or "let's begin ${bare.toLowerCase()} mode". Add other words you might use, separated by commas.`} divider={false}>
          <input className="mode-text-input" value={aliasText} placeholder="e.g. valo, gaming, ranked"
            onChange={(e) => setAliasText(e.target.value)}
            onBlur={() => set({ aliases: aliasText.split(",").map((s) => s.trim()).filter(Boolean) })} />
        </ModeBlock>
      </SettingSection>

      <SettingSection id="mode-start" title="When it starts" defaultOpen>
        <SettingRow icon={BellOff} label="Turn on Do Not Disturb" desc="Silences Windows notifications and Gizmo's notch alerts.">
          <Toggle on={mode.dnd} onChange={(v) => set({ dnd: v })} />
        </SettingRow>
        <ModeBlock icon={AppWindow} label="Open apps" desc="Apps that are already open are left as they are.">
          <AppChips list={mode.apps} icons={icons} addLabel="Add app" onAdd={() => openPicker("apps")} onRemove={(i) => set({ apps: mode.apps.filter((_, j) => j !== i) })} />
        </ModeBlock>
        <ModeBlock icon={Link2} label="Open links or files" desc="Websites, playlists (spotify:…), folders or documents.">
          <div className="mode-links">
            {mode.links.map((l, i) => (
              <div key={i} className="mode-link-row">
                <input className="mode-text-input" value={l} placeholder="https://… or C:\path\to\file"
                  onChange={(e) => set({ links: mode.links.map((x, j) => (j === i ? e.target.value : x)) })} />
                <button className="mode-icon-btn" onClick={() => set({ links: mode.links.filter((_, j) => j !== i) })}><X size={12} /></button>
              </div>
            ))}
            <button className="mode-chip add" onClick={() => set({ links: [...mode.links, ""] })}><Plus size={12} /> Add link</button>
          </div>
        </ModeBlock>
        <ModeBlock icon={XCircle} label="Close apps" desc="Distractions to close when the mode starts, like Discord during study.">
          <AppChips list={mode.closeApps} icons={icons} addLabel="Add app" onAdd={() => openPicker("closeApps")} onRemove={(i) => set({ closeApps: mode.closeApps.filter((_, j) => j !== i) })} />
        </ModeBlock>
        <ModeBlock icon={Volume2} label="Set volume" desc={mode.volume == null ? "Leave the volume alone." : `Volume goes to ${mode.volume}%.`}
          aside={<Toggle on={mode.volume != null} onChange={(v) => set({ volume: v ? 50 : null })} />}>
          {mode.volume != null && (
            <input className="mode-range" type="range" min={0} max={100} value={mode.volume} onChange={(e) => set({ volume: +e.target.value })} />
          )}
        </ModeBlock>
        <ModeBlock icon={Sun} label="Set brightness" desc={mode.brightness == null ? "Leave the brightness alone." : `Brightness goes to ${mode.brightness}%.`}
          aside={<Toggle on={mode.brightness != null} onChange={(v) => set({ brightness: v ? 60 : null })} />}>
          {mode.brightness != null && (
            <input className="mode-range" type="range" min={0} max={100} value={mode.brightness} onChange={(e) => set({ brightness: +e.target.value })} />
          )}
        </ModeBlock>
        <SettingRow icon={Timer} label="End by itself" desc="Turn the mode off after a while, like a focus session." divider={false}>
          <Dropdown value={String(mode.endAfterMinutes ?? 0)} onChange={(v) => set({ endAfterMinutes: +v || null })} options={END_OPTIONS} />
        </SettingRow>
      </SettingSection>

      <SettingSection id="mode-end" title="When it ends" defaultOpen>
        <SettingRow icon={XCircle} label="Close the apps it opened" desc="Only apps the mode opened. Apps you already had open stay.">
          <Toggle on={mode.endCloseApps} onChange={(v) => set({ endCloseApps: v })} />
        </SettingRow>
        <SettingRow icon={Undo2} label="Put settings back" desc="Do Not Disturb, volume and brightness go back to how they were." divider={false}>
          <Toggle on={mode.endRevert} onChange={(v) => set({ endRevert: v })} />
        </SettingRow>
      </SettingSection>

      <button className={`mode-delete ${confirmDelete ? "confirm" : ""}`} onClick={() => (confirmDelete ? onDelete() : setConfirmDelete(true))} onMouseLeave={() => setConfirmDelete(false)}>
        <Trash2 size={12} /> {confirmDelete ? "Click again to delete" : "Delete mode"}
      </button>

      {createPortal(<AnimatePresence>
        {picker && (
          <AppPicker apps={apps} onClose={() => setPicker(null)} onPick={(a) => {
            const list = mode[picker];
            if (!list.some((x) => x.path === a.path)) set({ [picker]: [...list, toApp(a)] } as Partial<Mode>);
            setPicker(null);
          }} />
        )}
      </AnimatePresence>, document.body)}
    </div>
  );
}

export function ModesTab() {
  const [modes, setModes] = useState<Mode[] | null>(null);
  const [active, setActive] = useState<ActiveMode | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [error, setError] = useState<string | null>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const icons = useMemo(() => Object.fromEntries(apps.filter((a) => a.icon).map((a) => [a.path, a.icon as string])), [apps]);

  useEffect(() => {
    invoke<Mode[]>("get_modes").then(setModes).catch(() => setModes([]));
    invoke<ActiveMode | null>("get_active_mode").then(setActive).catch(() => {});
    const un = listen<ActiveMode | null>("mode-changed", (e) => setActive(e.payload));
    return () => { un.then((f) => f()); };
  }, []);

  const loadApps = () => {
    if (apps.length) return;
    invoke<InstalledApp[]>("get_installed_apps")
      .then((list) => setApps([...list].sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => {});
  };
  useEffect(() => { if (modes?.some((m) => m.apps.length || m.closeApps.length)) loadApps(); }, [modes]); // eslint-disable-line react-hooks/exhaustive-deps

  const persist = (next: Mode[]) => {
    setModes(next);
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => invoke("save_modes", { modes: next }).catch(() => {}), 350);
  };
  const flush = (next: Mode[]) => { clearTimeout(saveTimer.current); return invoke("save_modes", { modes: next }); };

  const start = async (m: Mode) => {
    setError(null);
    if (modes) await flush(modes).catch(() => {});
    invoke<string>("start_mode", { id: m.id }).catch((e) => setError(String(e)));
  };
  const end = () => invoke<string>("end_mode").catch((e) => setError(String(e)));
  const add = (m: Mode) => { persist([...(modes ?? []), m]); setEditing(m.id); };

  if (modes === null) return null;
  const current = modes.find((m) => m.id === editing);

  if (current) {
    return (
      <Editor
        mode={current}
        active={active?.id === current.id}
        apps={apps}
        icons={icons}
        needApps={loadApps}
        onChange={(m) => persist(modes.map((x) => (x.id === m.id ? m : x)))}
        onDelete={() => { if (active?.id === current.id) end(); persist(modes.filter((x) => x.id !== current.id)); setEditing(null); }}
        onBack={() => { setModes((list) => (list ? list.map((m) => (m.id === current.id && !m.name.trim() ? { ...m, name: "Untitled" } : m)) : list)); setEditing(null); }}
        onStart={() => start(current)}
        onEnd={end}
      />
    );
  }

  return (
    <>
      <div className="modes-intro">
        Modes switch several things at once. Start one by voice ("start study mode", "let's begin gaming mode"), end it with
        "I'm done studying" or "exit this mode", or use the buttons here. The running mode's icon shows next to the time in the notch.
      </div>

      {error && <div className="modes-error">{error}</div>}

      <div className="modes-list">
        <AnimatePresence initial={false}>
          {modes.map((m, i) => {
            const on = active?.id === m.id;
            return (
              <motion.div
                key={m.id}
                layout
                className={`mode-card ${on ? "on" : ""}`}
                initial={{ opacity: 0, y: 10, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.9 }}
                transition={{ ...SPRING, delay: i * 0.03 }}
                onClick={() => setEditing(m.id)}
                whileTap={{ scale: 0.985 }}
              >
                <div className="mode-card-icon"><ModeIcon icon={m.icon} size={17} /></div>
                <div className="mode-card-text">
                  <span className="mode-card-name">{modeLabel(m.name || "Untitled")}{on && <span className="mode-on-pill">On</span>}</span>
                  <span className="mode-card-desc">{summary(m)}</span>
                </div>
                <motion.button className={`mode-run ${on ? "on" : ""}`} whileTap={{ scale: 0.9 }}
                  onClick={(e) => { e.stopPropagation(); if (on) end(); else start(m); }}>
                  {on ? <><Square size={11} /> End</> : <><Play size={11} /> Start</>}
                </motion.button>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      <div className="mode-templates">
        <span className="mode-templates-label">{modes.length ? "Add a mode" : "Start from a template"}</span>
        <div className="mode-chips">
          {TEMPLATES.filter((tpl) => !modes.some((m) => m.name.toLowerCase() === tpl.label.toLowerCase())).map((tpl) => (
            <motion.button key={tpl.label} className="mode-chip add" whileHover={{ y: -2 }} whileTap={{ scale: 0.92 }} transition={SPRING} onClick={() => add(tpl.make())}>
              <ModeIcon icon={tpl.make().icon} size={12} /> {tpl.label}
            </motion.button>
          ))}
          <motion.button className="mode-chip add primary" whileHover={{ y: -2 }} whileTap={{ scale: 0.92 }} transition={SPRING} onClick={() => add(blank("", "sparkles"))}>
            <Plus size={12} /> Blank mode
          </motion.button>
        </div>
      </div>
    </>
  );
}
