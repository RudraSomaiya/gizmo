//! Live glass for the Siri style. While the notch is open, the strip of screen behind it is copied
//! a number of times a second and sent to the notch as a small JPEG, so its glass edge can bend and
//! blur whatever is really behind it: the wallpaper, or an app window.
//!
//! The notch window is left out of screen capture while this runs (WDA_EXCLUDEFROMCAPTURE, Windows
//! 10 2004 and later), so the copy shows what is under the notch, not the notch itself. It is only
//! left out while capturing, so screenshots of an idle notch still show it.

use serde::{Deserialize, Serialize};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Emitter, Manager, Window};

#[derive(Deserialize, Clone, Copy)]
pub struct GlassRect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Serialize, Clone)]
struct GlassFrame {
    image: String,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Clone)]
struct Target {
    app: AppHandle,
    label: String,
    hwnd: isize,
    css: GlassRect,
    // Physical screen pixels
    left: i32,
    top: i32,
    width: i32,
    height: i32,
    interval: Duration,
}

static TARGET: Mutex<Option<Target>> = Mutex::new(None);
static RUNNING: AtomicBool = AtomicBool::new(false);
static UNSUPPORTED: AtomicBool = AtomicBool::new(false);

/// Starts, moves or stops the live glass. `rect` is in the calling window's CSS pixels; `fps` 0 or
/// no rect stops it. Returns false where Windows can't leave the notch out of capture (then the
/// notch falls back to the wallpaper copy).
#[tauri::command]
pub fn glass_capture(window: Window, rect: Option<GlassRect>, fps: u32) -> bool {
    if UNSUPPORTED.load(Ordering::Relaxed) {
        return false;
    }
    let target = match rect {
        Some(css) if fps > 0 && css.width >= 4.0 && css.height >= 4.0 => {
            let (Ok(hwnd), Ok(origin)) = (window.hwnd(), window.inner_position()) else { return false };
            let scale = window.scale_factor().unwrap_or(1.0);
            let px = |v: f64| (v * scale).round() as i32;
            Some(Target {
                app: window.app_handle().clone(),
                label: window.label().to_string(),
                hwnd: hwnd.0 as isize,
                css,
                left: origin.x + px(css.x),
                top: origin.y + px(css.y),
                width: px(css.width).min(4096),
                height: px(css.height).min(1024),
                interval: Duration::from_millis(1000 / fps.clamp(1, 60) as u64),
            })
        }
        _ => None,
    };
    let start = target.is_some();
    *TARGET.lock().unwrap() = target;
    if start && !RUNNING.swap(true, Ordering::SeqCst) {
        std::thread::Builder::new().name("glass".into()).spawn(run).ok();
    }
    true
}

fn set_excluded(hwnd: isize, excluded: bool) -> bool {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{SetWindowDisplayAffinity, WDA_EXCLUDEFROMCAPTURE, WDA_NONE};
    unsafe { SetWindowDisplayAffinity(HWND(hwnd as *mut _), if excluded { WDA_EXCLUDEFROMCAPTURE } else { WDA_NONE }).is_ok() }
}

fn run() {
    let mut excluded: Option<isize> = None;
    let mut last_sum = 0u64;
    let mut last_rect = (0, 0, 0, 0);
    loop {
        let Some(t) = TARGET.lock().unwrap().clone() else { break };
        let started = Instant::now();
        if excluded != Some(t.hwnd) {
            if let Some(old) = excluded {
                set_excluded(old, false);
            }
            if !set_excluded(t.hwnd, true) {
                crate::diagnostics::log("live glass: this Windows can't leave the notch out of capture");
                UNSUPPORTED.store(true, Ordering::Relaxed);
                let _ = t.app.emit_to(t.label.as_str(), "glass-unsupported", ());
                *TARGET.lock().unwrap() = None;
                break;
            }
            excluded = Some(t.hwnd);
            // Give the compositor a frame to apply it, so the first copy doesn't include the notch.
            std::thread::sleep(Duration::from_millis(34));
        }
        if let Some(pixels) = grab(t.left, t.top, t.width, t.height) {
            // Skip frames where nothing behind the notch changed (a cheap sampled checksum).
            let sum = pixels.iter().step_by(61).fold(0u64, |a, &b| a.wrapping_mul(31).wrapping_add(b as u64));
            let rect = (t.left, t.top, t.width, t.height);
            if sum != last_sum || rect != last_rect {
                last_sum = sum;
                last_rect = rect;
                if let Some(image) = encode(pixels, t.width as u32, t.height as u32) {
                    let frame = GlassFrame { image, x: t.css.x, y: t.css.y, width: t.css.width, height: t.css.height };
                    let _ = t.app.emit_to(t.label.as_str(), "glass-frame", frame);
                }
            }
        }
        if let Some(rest) = t.interval.checked_sub(started.elapsed()) {
            std::thread::sleep(rest);
        }
    }
    if let Some(hwnd) = excluded {
        set_excluded(hwnd, false);
    }
    RUNNING.store(false, Ordering::SeqCst);
    // A start that came in while this loop was ending
    if TARGET.lock().unwrap().is_some() && !RUNNING.swap(true, Ordering::SeqCst) {
        std::thread::Builder::new().name("glass".into()).spawn(run).ok();
    }
}

/// BGRA pixels of a screen rectangle, layered windows included.
fn grab(left: i32, top: i32, width: i32, height: i32) -> Option<Vec<u8>> {
    use windows::Win32::Graphics::Gdi::{
        BitBlt, CreateCompatibleBitmap, CreateCompatibleDC, DeleteDC, DeleteObject, GetDC, GetDIBits, ReleaseDC, SelectObject,
        BITMAPINFO, BITMAPINFOHEADER, BI_RGB, CAPTUREBLT, DIB_RGB_COLORS, RGBQUAD, SRCCOPY,
    };
    if width <= 0 || height <= 0 {
        return None;
    }
    unsafe {
        let screen = GetDC(None);
        let mem = CreateCompatibleDC(Some(screen));
        let bitmap = CreateCompatibleBitmap(screen, width, height);
        let old = SelectObject(mem, bitmap.into());
        let ok = BitBlt(mem, 0, 0, width, height, Some(screen), left, top, SRCCOPY | CAPTUREBLT).is_ok();
        let mut info = BITMAPINFO {
            bmiHeader: BITMAPINFOHEADER {
                biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
                biWidth: width,
                biHeight: -height,
                biPlanes: 1,
                biBitCount: 32,
                biCompression: BI_RGB.0,
                ..Default::default()
            },
            bmiColors: [RGBQUAD::default(); 1],
        };
        let mut pixels = vec![0u8; (width * height * 4) as usize];
        let read = ok
            && GetDIBits(mem, bitmap, 0, height as u32, Some(pixels.as_mut_ptr() as *mut _), &mut info, DIB_RGB_COLORS) != 0;
        SelectObject(mem, old);
        let _ = DeleteObject(bitmap.into());
        let _ = DeleteDC(mem);
        ReleaseDC(None, screen);
        read.then_some(pixels)
    }
}

/// A JPEG data URL, halved on high-DPI screens: the glass blurs it anyway.
fn encode(bgra: Vec<u8>, width: u32, height: u32) -> Option<String> {
    use base64::Engine;
    let half = width > 640;
    let (w, h) = if half { (width / 2, height / 2) } else { (width, height) };
    let mut rgb = Vec::with_capacity((w * h * 3) as usize);
    for y in 0..h {
        for x in 0..w {
            if half {
                let mut acc = [0u32; 3];
                for (dx, dy) in [(0, 0), (1, 0), (0, 1), (1, 1)] {
                    let i = (((y * 2 + dy) * width + x * 2 + dx) * 4) as usize;
                    acc[0] += bgra[i + 2] as u32;
                    acc[1] += bgra[i + 1] as u32;
                    acc[2] += bgra[i] as u32;
                }
                rgb.extend(acc.map(|v| (v / 4) as u8));
            } else {
                let i = ((y * width + x) * 4) as usize;
                rgb.extend([bgra[i + 2], bgra[i + 1], bgra[i]]);
            }
        }
    }
    let mut out = Vec::new();
    image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 78)
        .encode(&rgb, w, h, image::ExtendedColorType::Rgb8)
        .ok()?;
    Some(format!("data:image/jpeg;base64,{}", base64::engine::general_purpose::STANDARD.encode(out)))
}
