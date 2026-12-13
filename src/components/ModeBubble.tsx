import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { setVisibleInterval } from "../hooks/visibleInterval";
import { ModeIcon, modeLabel, type ActiveMode } from "../modeIcons";
import { RollingDigits } from "./TimerBubble";

const SIZE = 30;
const R = 11.5;
const CIRC = 2 * Math.PI * R;
const BOUNCY = { type: "spring", stiffness: 520, damping: 24 } as const;

const clock = (s: number) => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}` : `${m}:${String(sec).padStart(2, "0")}`;
};

/**
 * A mode that ends by itself: a bubble on the left of the notch whose ring empties until the
 * mode ends, with the mode's icon inside. Hover it for the time left and an End button.
 * It doesn't keep a smart or hidden notch on screen: it goes up with the notch.
 */
export function ModeBubble({ mode, hidden }: { mode: ActiveMode & { endsAt: number }; hidden: boolean }) {
  const [now, setNow] = useState(() => Date.now());
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const id = setVisibleInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const total = Math.max(1, mode.endsAt - mode.startedAt);
  const left = Math.max(0, mode.endsAt - now);
  const ratio = left / total;

  return (
    <motion.div
      className={`timer-bubble mode-bubble running${open ? " open" : ""}`}
      layout
      initial={{ scale: 0, opacity: 0, x: 24 }}
      animate={{ scale: 1, opacity: 1, x: 0, y: hidden ? -60 : 0 }}
      exit={{ scale: 0, opacity: 0, x: 24, transition: { duration: 0.18 } }}
      transition={{ ...BOUNCY, layout: BOUNCY }}
      style={{ borderRadius: SIZE / 2 }}
      onHoverStart={() => setOpen(true)}
      onHoverEnd={() => setOpen(false)}
      title={`${modeLabel(mode.name)} is on`}
    >
      <motion.div layout="position" className="timer-ring">
        <svg className="timer-ring-svg" width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
          <circle className="timer-ring-track" cx={SIZE / 2} cy={SIZE / 2} r={R} />
          <circle className="timer-ring-fill" cx={SIZE / 2} cy={SIZE / 2} r={R} strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - ratio)} />
        </svg>
        <motion.span
          key={mode.icon}
          className="timer-ring-icon mode-ring-icon"
          initial={{ scale: 0.3, rotate: -40 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", stiffness: 520, damping: 14 }}
        >
          <ModeIcon icon={mode.icon} size={12} strokeWidth={2.4} />
        </motion.span>
      </motion.div>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            key="detail"
            className="timer-detail"
            initial={{ opacity: 0, x: 6 }}
            animate={{ opacity: 1, x: 0, transition: { delay: 0.05 } }}
            exit={{ opacity: 0, x: 6, transition: { duration: 0.08 } }}
          >
            <span className="timer-label">{modeLabel(mode.name)}</span>
            <RollingDigits text={clock(left / 1000)} />
            <motion.button
              className="tb-btn stop"
              whileHover={{ scale: 1.15 }}
              whileTap={{ scale: 0.85 }}
              onClick={(e) => { e.stopPropagation(); invoke("end_mode").catch(() => {}); }}
              aria-label="End mode"
            >
              <X size={12} strokeWidth={2.8} />
            </motion.button>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
