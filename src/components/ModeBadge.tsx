import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { ModeIcon, modeLabel, type ActiveMode } from "../modeIcons";

/** The running mode's icon beside the time. Click once to show "End", click again to end it. */
export function ModeBadge({ mode }: { mode: ActiveMode }) {
  const [arming, setArming] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const click = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (arming) {
      setArming(false);
      invoke("end_mode").catch(() => {});
      return;
    }
    setArming(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setArming(false), 3000);
  };

  return (
    <motion.button
      className={`mode-badge${arming ? " arming" : ""}`}
      title={arming ? `End ${modeLabel(mode.name)}` : `${modeLabel(mode.name)} is on: click to end`}
      onClick={click}
      initial={{ scale: 0, rotate: -30, opacity: 0 }}
      animate={{ scale: 1, rotate: 0, opacity: 1 }}
      exit={{ scale: 0, rotate: 30, opacity: 0 }}
      transition={{ type: "spring", stiffness: 520, damping: 15 }}
      whileTap={{ scale: 0.85 }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={arming ? "x" : mode.icon}
          className="mode-badge-glyph"
          initial={{ scale: 0.4, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.4, opacity: 0 }}
          transition={{ type: "spring", stiffness: 600, damping: 20 }}
        >
          {arming ? <X size={13} strokeWidth={2.4} /> : <ModeIcon icon={mode.icon} size={14} strokeWidth={2.1} />}
        </motion.span>
      </AnimatePresence>
    </motion.button>
  );
}
