import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { recheckBackdrop } from "../backdrop";

/** Siri Glass: a black notch whose bottom edge is clear glass. What's behind the notch shows through
 *  that edge, magnified into the edge by a lens like light through thick glass, with a lit rim. Drawn
 *  inside the notch's fill layer, so it follows the notch's shape (flares included) as it springs. */

// How deep the glass edge is (CSS px) at the default Glass height: while voice shows, on other open
// panels, and on the idle pill. The Glass height setting multiplies these.
const VOICE_BAND = 30;
const PANEL_BAND = 14;
const IDLE_BAND = 9;
export const SIRI_VOICE_RADIUS = 24;
// The glass layer reaches this far past the notch on every side, so its blur never fades inside it.
const PAD = 12;
// How far the lens reaches in at the very edge, in px of background.
const LENS_SCALE = 46;
const LIVE_FPS = 30;

export const GLASS_HEIGHT_KEY = "gizmo-siri-glass-height";

export function siriBand(kind: "voice" | "panel" | "idle", heightScale: number) {
  const base = kind === "voice" ? VOICE_BAND : kind === "panel" ? PANEL_BAND : IDLE_BAND;
  return Math.round(base * heightScale);
}

/** Extra height the voice panel gets for its glass edge (part of the edge overlaps its padding). */
export function siriVoiceExtra(heightScale: number) {
  return Math.max(0, siriBand("voice", heightScale) - 6);
}

interface Frame {
  image: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** True while the Siri Glass style is on (the theme puts style-siri on the root element). */
export function useSiriStyle() {
  const root = document.documentElement;
  const [on, setOn] = useState(() => root.classList.contains("style-siri"));
  useEffect(() => {
    const observer = new MutationObserver(() => setOn(root.classList.contains("style-siri")));
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, [root]);
  return on;
}

const maps = new Map<string, string>();

/** Displacement map for the lens, for the glass layer (the body plus PAD on every side). Near the
 *  bottom and side edges of the body each pixel takes its colour from further inside, along a curve
 *  like the edge of a thick glass slab: barely at first, then steeply at the rim, so what's behind is
 *  magnified into the edge. Red moves x, green moves y; 128 is no move. The top is the screen edge
 *  (or, for the pill, black), so it has none. */
function lensMap(bodyW: number, bodyH: number, flare: number, r: number, band: number): string {
  const W = Math.max(1, Math.round(bodyW + flare * 2 + PAD * 2));
  const H = Math.max(1, Math.round(bodyH + PAD * 2));
  const key = `${W}x${H}x${flare}x${r}x${band}`;
  const cached = maps.get(key);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  const img = ctx.createImageData(W, H);
  const left = PAD + flare, right = W - PAD - flare, bottom = H - PAD, reach = Math.max(4, band * 1.1);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const cx = Math.min(right, Math.max(left, x + 0.5)), cy = Math.min(bottom, y + 0.5);
      let dx = 0, dy = 0, d: number;
      if (cy > bottom - r && (cx < left + r || cx > right - r)) {
        const ox = cx < left + r ? left + r : right - r, oy = bottom - r;
        const vx = cx - ox, vy = cy - oy, len = Math.hypot(vx, vy) || 1;
        d = Math.max(0, r - len);
        dx = -vx / len;
        dy = -vy / len;
      } else {
        const toBottom = bottom - cy, toLeft = cx - left, toRight = right - cx;
        d = Math.min(toBottom, toLeft, toRight);
        if (d === toBottom) dy = -1;
        else if (d === toLeft) dx = 1;
        else dx = -1;
      }
      const t = Math.min(1, Math.max(0, 1 - d / reach));
      const k = 1 - Math.sqrt(1 - t * t);  // the slope of a rounded glass edge
      const i = (y * W + x) * 4;
      img.data[i] = 128 + dx * k * 127;
      img.data[i + 1] = 128 + dy * k * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL();
  if (maps.size > 60) maps.clear();
  maps.set(key, url);
  return url;
}

interface Props {
  /** Size the notch body is heading to (CSS px before the UI scale), flares not included. */
  width: number;
  height: number;
  /** Where the notch's top is in its window (CSS px before the UI scale): 0, or the pill's gap. */
  top: number;
  flare: number;
  radius: number;
  /** Radius of the top corners: 0 under the screen edge, the same as the bottom for the pill. */
  topRadius?: number;
  band: number;
  /** Copy the screen behind the notch while true; otherwise the wallpaper copy (or a tint) shows. */
  live: boolean;
  scale: number;
  thinking: boolean;
}

export function SiriGlass({ width, height, top, flare, radius, topRadius = 0, band, live, scale, thinking }: Props) {
  // The newest copy of what's behind the notch. Kept after the notch closes, so the next time it opens
  // it starts from what was last behind it (almost always still right) instead of the wallpaper.
  const [frame, setFrame] = useState<Frame | null>(null);

  useEffect(() => {
    const frames = listen<Frame>("glass-frame", (e) => setFrame(e.payload));
    return () => {
      frames.then((off) => off());
      invoke("glass_capture", { rect: null, fps: 0 }).catch(() => {});
    };
  }, []);

  // The capture covers where the notch is going, centred like the notch, plus PAD for the lens.
  useEffect(() => {
    if (!live) {
      invoke("glass_capture", { rect: null, fps: 0 }).catch(() => {});
      return;
    }
    const w = (width + flare * 2 + PAD * 2) * scale;
    const h = (height + PAD) * scale;
    invoke("glass_capture", { rect: { x: window.innerWidth / 2 - w / 2, y: top * scale, width: w, height: h }, fps: LIVE_FPS }).catch(() => {});
  }, [live, width, height, top, flare, scale]);

  // The notch moved or changed size: is an app window behind its new spot? (Answer before it settles.)
  useEffect(() => {
    recheckBackdrop();
    const again = window.setTimeout(recheckBackdrop, 320);
    return () => window.clearTimeout(again);
  }, [width, height, top]);

  const map = useMemo(() => lensMap(width, height, flare, radius, band), [width, height, flare, radius, band]);
  const layerW = width + flare * 2 + PAD * 2;
  const layerH = height + PAD * 2;
  const showFrame = live && frame;

  return (
    <>
      <svg className="siri-defs" width="0" height="0" aria-hidden>
        <filter id="gizmo-lens" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage href={map} x="0" y="0" width={layerW} height={layerH} preserveAspectRatio="none" result="map" />
          <feDisplacementMap in="SourceGraphic" in2="map" scale={LENS_SCALE} xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
      <div
        className={`siri-glass${showFrame ? " live" : live ? " pending" : ""}`}
        style={{
          inset: -PAD,
          ...(showFrame ? { backgroundImage: `url(${frame.image})`, backgroundSize: `${frame.width / scale}px ${frame.height / scale}px`, backgroundPosition: `center ${PAD}px` } : {}),
        }}
      />
      <div className="siri-body" style={{ ["--siri-band" as string]: `${band}px` }} />
      <div className="siri-rim" style={{ left: flare, right: flare, borderRadius: `${topRadius}px ${topRadius}px ${radius}px ${radius}px` }}>
        {thinking && <i className="siri-sweep" />}
      </div>
    </>
  );
}
