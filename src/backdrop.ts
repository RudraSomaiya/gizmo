import { invoke } from "@tauri-apps/api/core";
import { setVisibleInterval } from "./hooks/visibleInterval";


interface WallpaperBackdrop {
  image: string;
  imageWidth: number;
  imageHeight: number;
  fit: string;
  monitorWidth: number;
  monitorHeight: number;
  monitorScale: number;
  windowX: number;
  windowY: number;
  windowWidth: number;
  windowHeight: number;
}

// Blur of the 640px copy per glass style; on screen it is about three times larger.
const STYLE_BLUR: Record<string, number> = { frosted: 9, liquid: 3, siri: 4 };

const VARS = ["--backdrop-image", "--backdrop-size", "--backdrop-x", "--backdrop-top", "--backdrop-bottom"];

let enabled = false;
let generation = 0;
let loaded = false;
let covered = false;
let watch: number | undefined;
let watchMs = 0;
let backdropRoot: HTMLElement | null = null;

// Only the notch and dock draw a backdrop; other windows skip loading the wallpaper.
export function enableBackdrop() {
  enabled = true;
}

export function usesBackdrop(style: string | null) {
  return !!style && Object.prototype.hasOwnProperty.call(STYLE_BLUR, style);
}

// Where Windows draws the wallpaper on the monitor, in logical pixels.
function wallpaperRect(d: WallpaperBackdrop) {
  const mw = d.monitorWidth;
  const mh = d.monitorHeight;
  let w = mw;
  let h = mh;
  if (d.fit === "center") {
    w = d.imageWidth / d.monitorScale;
    h = d.imageHeight / d.monitorScale;
  } else if (d.fit !== "stretch") {
    // fill (and tile/span, approximated) covers the screen; fit letterboxes
    const ratio = d.fit === "fit" ? Math.min(mw / d.imageWidth, mh / d.imageHeight) : Math.max(mw / d.imageWidth, mh / d.imageHeight);
    w = d.imageWidth * ratio;
    h = d.imageHeight * ratio;
  }
  return { x: (mw - w) / 2, y: (mh - h) / 2, w, h };
}

function showBackdrop(root: HTMLElement) {
  root.classList.toggle("has-backdrop", loaded && !covered);
}

// Asks whether an app window is behind the notch or dock, whichever this window draws.
async function checkCovered(root: HTMLElement) {
  const r = document.querySelector<HTMLElement>(".nectar, .dock")?.getBoundingClientRect();
  if (!r || r.width < 1 || r.height < 1) return;
  // A notch tucked away above the screen (smart or hidden mode) overlaps nothing; keep what was last
  // behind it rather than claiming the wallpaper, so it doesn't flash the wallpaper as it slides in.
  if (r.bottom <= 0) return;
  const rect = { x: r.x, y: r.y, width: r.width, height: r.height };
  const next = await invoke<boolean>("is_backdrop_covered", { rect }).catch(() => covered);
  if (!loaded || next === covered) return;
  covered = next;
  showBackdrop(root);
}

function clearBackdrop(root: HTMLElement) {
  loaded = false;
  window.clearInterval(watch);
  watch = undefined;
  watchMs = 0;
  root.classList.remove("has-backdrop");
  for (const name of VARS) root.style.removeProperty(name);
}

export async function applyBackdrop(root: HTMLElement, style: string) {
  const current = ++generation;
  // Siri Glass always uses it: its idle glass edge shows the wallpaper. The other styles ask first.
  const wanted = style === "siri" || localStorage.getItem("nectar-glass-wallpaper") === "true";
  if (!enabled || !usesBackdrop(style) || !wanted) {
    clearBackdrop(root);
    return;
  }
  const d = await invoke<WallpaperBackdrop | null>("get_wallpaper_backdrop", { blur: STYLE_BLUR[style] }).catch(() => null);
  if (current !== generation) return;
  if (!d) {
    clearBackdrop(root);
    return;
  }

  const r = wallpaperRect(d);
  // The notch is zoomed and the dock scaled by the UI scale, so lengths are given before scaling.
  const scale = parseFloat(localStorage.getItem("nectar-scale") || "1") || 1;
  const px = (v: number) => `${(v / scale).toFixed(2)}px`;
  // Both are centred horizontally in their window, so the image is lined up from the centre.
  const dx = r.x + r.w / 2 - (d.windowX + d.windowWidth / 2);

  root.style.setProperty("--backdrop-image", `url("${d.image}")`);
  root.style.setProperty("--backdrop-size", `${px(r.w)} ${px(r.h)}`);
  root.style.setProperty("--backdrop-x", `calc(50% + ${px(dx)})`);
  // The notch hangs from the top of its window; the dock sits on the bottom of its window.
  root.style.setProperty("--backdrop-top", px(r.y - d.windowY));
  root.style.setProperty("--backdrop-bottom", `calc(100% + ${px(r.y + r.h - d.windowY - d.windowHeight)})`);
  loaded = true;
  backdropRoot = root;
  showBackdrop(root);
  // Siri Glass shows the wallpaper only through a thin edge, right where a window switch is noticed
  // first, so it looks again more often.
  const ms = style === "siri" ? 250 : 600;
  if (watch === undefined || watchMs !== ms) {
    window.clearInterval(watch);
    watch = setVisibleInterval(() => checkCovered(root), ms);
    watchMs = ms;
  }
  checkCovered(root);
}

/** Look again right away whether an app window is behind the surface (after it moved or grew). */
export function recheckBackdrop() {
  if (loaded && backdropRoot) checkCovered(backdropRoot);
}
