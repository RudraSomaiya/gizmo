import { Component, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";

/** How often a window may crash and reload before it gives up (per minute). */
const MAX_RELOADS = 3;
const WINDOW_MS = 60_000;

/**
 * Catches a crash while drawing a window. Without it, one bad value (an odd app name, a media title)
 * blanks the whole window, and for the dock that means no dock and no Windows taskbar.
 * The error goes to Gizmo's log and the window reloads. If it keeps crashing, it stops reloading;
 * the dock also turns itself off, which gives the Windows taskbar back.
 */
export class ErrorBoundary extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown, info: { componentStack?: string | null }) {
    const message = `${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}${info.componentStack ? `\n${info.componentStack.split("\n").slice(0, 6).join("\n")}` : ""}`;
    invoke("log_frontend_error", { window: this.props.name, message }).catch(() => {});

    const key = `gizmo-crashes-${this.props.name}`;
    const now = Date.now();
    let recent: number[] = [];
    try { recent = (JSON.parse(sessionStorage.getItem(key) || "[]") as number[]).filter((t) => now - t < WINDOW_MS); } catch { /* corrupt: start over */ }
    recent.push(now);
    try { sessionStorage.setItem(key, JSON.stringify(recent)); } catch { /* storage full: still reload */ }

    if (recent.length <= MAX_RELOADS) {
      setTimeout(() => window.location.reload(), 400);
      return;
    }
    if (this.props.name === "dock") {
      invoke("log_frontend_error", { window: "dock", message: "dock keeps crashing: turned it off and gave the taskbar back" }).catch(() => {});
      invoke("save_setting", { key: "nectar-dock-enabled", value: "false" }).catch(() => {});
      invoke("toggle_dock", { enable: false }).catch(() => {});
    }
    // Try again in a minute rather than stay blank: if the dock is turned back on later, or whatever
    // broke the window has gone, it works again without a restart.
    setTimeout(() => window.location.reload(), WINDOW_MS);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
