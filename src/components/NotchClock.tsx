import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { motion } from "framer-motion";
import { Flag, Pause, Play, RotateCcw } from "lucide-react";
import type { Stopwatch } from "../hooks/useStopwatch";
import { formatStopwatch } from "../clockFormat";
import { useT } from "../i18n";
import { setVisibleInterval } from "../hooks/visibleInterval";
import { RollingDigits } from "./TimerBubble";

type Tab = "timer" | "stopwatch";

const TAB_KEY = "nectar-clock-tab";
const DRAFT_KEY = "gizmo-timer-draft";
const PRESS = { whileHover: { scale: 1.08 }, whileTap: { scale: 0.88 }, transition: { type: "spring", stiffness: 520, damping: 18 } } as const;

/** A round icon button that springs when you press it. tone: go (green), stop (red) or plain. */
function RoundButton({ tone, label, onClick, disabled, children }: { tone: "go" | "stop" | "plain"; label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <motion.button className={`clock-round ${tone}`} aria-label={label} title={label} onClick={onClick} disabled={disabled} {...(disabled ? {} : PRESS)}>
      {children}
    </motion.button>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

/** One number you can click and type into (minutes or seconds), or scroll to nudge. */
function TimeField({ value, max, digits, onChange, onEnter, label }: { value: number; max: number; digits: number; onChange: (n: number) => void; onEnter: () => void; label: string }) {
  const ref = useRef<HTMLInputElement>(null);
  const [text, setText] = useState<string | null>(null);  // what you're typing, while the field has focus
  const focusKeys = (on: boolean) => invoke("set_window_keyboard_focus", { enabled: on }).catch(() => {});
  return (
    <input
      ref={ref}
      className="clock-field"
      aria-label={label}
      inputMode="numeric"
      spellCheck={false}
      value={text ?? (digits === 2 ? pad(value) : String(value).padStart(2, "0"))}
      style={{ width: `${Math.max(2, (text ?? String(value)).length) * 0.62}em` }}
      onMouseDown={() => { focusKeys(true).finally(() => ref.current?.select()); }}
      onFocus={() => { setText(""); }}
      onBlur={() => { setText(null); focusKeys(false); }}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, "").slice(-digits);
        setText(t);
        onChange(Math.min(max, Number(t || 0)));
      }}
      onKeyDown={(e) => { if (e.key === "Enter") { ref.current?.blur(); onEnter(); } }}
      onWheel={(e) => { e.stopPropagation(); onChange(Math.max(0, Math.min(max, value + (e.deltaY < 0 ? 1 : -1)))); }}
    />
  );
}

export function StopwatchReadout({ base, startedAt, precise }: { base: number; startedAt: number | null; precise: boolean }) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (startedAt === null) return;
    const id = setVisibleInterval(() => setNow(Date.now()), precise ? 50 : 250);
    return () => clearInterval(id);
  }, [startedAt, precise]);

  const ms = base + (startedAt === null ? 0 : Math.max(0, Math.max(now, startedAt) - startedAt));
  return <>{formatStopwatch(ms, precise)}</>;
}

function remember(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    return;
  }
}

function readTab(): Tab {
  try {
    return localStorage.getItem(TAB_KEY) === "stopwatch" ? "stopwatch" : "timer";
  } catch {
    return "timer";
  }
}

interface Props {
  timerEnabled: boolean;
  stopwatchEnabled: boolean;
  solo: boolean;
  timerSeconds: number;
  isTimerRunning: boolean;
  formatTimerTime: (seconds: number) => string;
  onStartTimer: (seconds: number) => void;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  stopwatch: Stopwatch;
}

export function NotchClock({
  timerEnabled,
  stopwatchEnabled,
  solo,
  timerSeconds,
  isTimerRunning,
  formatTimerTime,
  onStartTimer,
  onToggleTimer,
  onResetTimer,
  stopwatch,
}: Props) {
  const t = useT();
  const [savedTab, setSavedTab] = useState<Tab>(readTab);
  // The time you're setting (remembered, so the next timer starts from your last one).
  const [draft, setDraftState] = useState<{ m: number; s: number }>(() => {
    try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "") ?? { m: 5, s: 0 }; } catch { return { m: 5, s: 0 }; }
  });
  const setDraft = (d: { m: number; s: number }) => { setDraftState(d); remember(DRAFT_KEY, JSON.stringify(d)); };
  // Nothing set yet (or reset): the numbers are editable. Running or paused: they count down.
  const editing = !isTimerRunning && timerSeconds === 0;
  const start = () => { const total = draft.m * 60 + draft.s; if (total > 0) onStartTimer(total); };

  useEffect(() => () => void invoke("set_window_keyboard_focus", { enabled: false }).catch(() => {}), []);

  const tab: Tab = savedTab === "stopwatch" && stopwatchEnabled ? "stopwatch" : timerEnabled ? "timer" : "stopwatch";

  const pickTab = (next: Tab) => {
    setSavedTab(next);
    remember(TAB_KEY, next);
  };

  const recentLaps = stopwatch.laps.slice(-3).map((total, i, list) => {
    const index = stopwatch.laps.length - list.length + i;
    const previous = index === 0 ? 0 : stopwatch.laps[index - 1];
    return { number: index + 1, split: total - previous };
  });

  return (
    <div className={`timer-column${solo ? " solo" : ""}`}>
      <div className="timer-section-new">
        {timerEnabled && stopwatchEnabled && (
          <div className="clock-tabs" role="tablist">
            <button role="tab" aria-selected={tab === "timer"} className={tab === "timer" ? "active" : ""} onClick={() => pickTab("timer")}>
              {t("clock.timer")}
            </button>
            <button
              role="tab"
              aria-selected={tab === "stopwatch"}
              className={tab === "stopwatch" ? "active" : ""}
              onClick={() => pickTab("stopwatch")}
            >
              {t("clock.stopwatch")}
            </button>
          </div>
        )}

        {tab === "timer" ? (
          <>
            <div className="clock-display">
              {editing ? (
                <span className="clock-edit">
                  <TimeField value={draft.m} max={999} digits={3} label="Minutes" onChange={(m) => setDraft({ ...draft, m })} onEnter={start} />
                  <span className="clock-colon">:</span>
                  <TimeField value={draft.s} max={59} digits={2} label="Seconds" onChange={(sec) => setDraft({ ...draft, s: sec })} onEnter={start} />
                </span>
              ) : (
                <span className="clock-live" title="Reset to set a new time">
                  <RollingDigits text={formatTimerTime(timerSeconds)} />
                </span>
              )}
              <span className="clock-hint">{editing ? "Click a number to type, or scroll it" : isTimerRunning ? "Running" : "Paused"}</span>
            </div>

            <div className="clock-buttons">
              <RoundButton tone="go" label={isTimerRunning ? t("clock.pause") : t("clock.start")} onClick={editing ? start : onToggleTimer} disabled={editing && draft.m * 60 + draft.s === 0}>
                {isTimerRunning ? <Pause size={17} /> : <Play size={17} className="nudge-play" />}
              </RoundButton>
              <RoundButton tone="stop" label={t("clock.reset")} onClick={onResetTimer} disabled={editing}>
                <RotateCcw size={16} />
              </RoundButton>
            </div>
          </>
        ) : (
          <>
            <div className="clock-display">
              <span className="clock-live precise">
                <StopwatchReadout base={stopwatch.base} startedAt={stopwatch.startedAt} precise />
              </span>
            </div>

            <div className="clock-buttons">
              <RoundButton tone="go" label={stopwatch.running ? t("clock.pause") : t("clock.start")} onClick={stopwatch.toggle}>
                {stopwatch.running ? <Pause size={17} /> : <Play size={17} className="nudge-play" />}
              </RoundButton>
              <RoundButton tone="plain" label={t("clock.lap")} onClick={stopwatch.lap} disabled={!stopwatch.running && stopwatch.base === 0}>
                <Flag size={15} />
              </RoundButton>
              <RoundButton tone="stop" label={t("clock.reset")} onClick={stopwatch.reset} disabled={!stopwatch.running && stopwatch.base === 0}>
                <RotateCcw size={16} />
              </RoundButton>
            </div>

            <div className="sw-laps">
              {recentLaps.length === 0 && <span className="sw-hint">{t("clock.laps.empty")}</span>}
              {recentLaps.map((lap) => (
                <div key={lap.number} className="sw-lap">
                  <span>{t("clock.lapNumber", { number: lap.number })}</span>
                  <span>{formatStopwatch(lap.split, true)}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
