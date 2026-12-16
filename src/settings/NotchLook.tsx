import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { PanelTop, GlassWater } from "lucide-react";
import { SettingRow } from "./SettingRow";
import { useT } from "../i18n";
import { GLASS_HEIGHT_KEY } from "../components/SiriGlass";

function save(key: string, value: string) {
  localStorage.setItem(key, value);
  invoke("save_setting", { key, value }).catch(() => { });
}

/** Pill: the notch floats a little below the top of the screen, rounded all round, like a floating dock. */
export function NotchPill() {
  const t = useT();
  const [on, setOn] = useState(() => localStorage.getItem("gizmo-notch-pill") === "true");
  const toggle = () => {
    const next = !on;
    setOn(next);
    save("gizmo-notch-pill", String(next));
  };
  return (
    <SettingRow icon={PanelTop} label={t("appearance.notchPill")} desc={t("appearance.notchPill.desc")}>
      <label className="toggle-switch">
        <input type="checkbox" checked={on} onChange={toggle} />
        <span className="slider"></span>
      </label>
    </SettingRow>
  );
}

/** Siri Glass: how far up the notch the glass edge reaches before it turns solid black. */
export function SiriGlassHeight() {
  const t = useT();
  const [value, setValue] = useState(() => Number(localStorage.getItem(GLASS_HEIGHT_KEY)) || 1);
  const change = (v: number) => {
    setValue(v);
    save(GLASS_HEIGHT_KEY, String(v));
  };
  return (
    <SettingRow icon={GlassWater} label={t("appearance.glassHeight")} desc={t("appearance.glassHeight.desc", { percent: Math.round(value * 100) })}>
      <input
        type="range"
        min="0.5"
        max="2.5"
        step="0.1"
        value={value}
        onChange={(e) => change(parseFloat(e.target.value))}
        className="settings-slider"
        aria-label={t("appearance.glassHeight")}
      />
    </SettingRow>
  );
}
