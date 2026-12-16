<div align="center">

<img src="docs/images/logo.png" alt="Gizmo's owl logo" width="112">

# Gizmo

Hold a key and talk to your PC. Gizmo opens apps, sets timers, types for you and answers questions,<br>
and it lives in a notch at the top of the screen and a dock at the bottom. Free and open source, for Windows.

[![Tauri 2][badge-tauri]][link-tauri]
[![Rust][badge-rust]][link-rust]
[![React][badge-react]][link-react]
[![Python 3.12][badge-python]][link-python]
[![Windows 10 | 11][badge-windows]][link-windows]
[![License: GPL-3.0][badge-license]](LICENSE)

<img src="docs/images/notch-timer.png" alt="The notch at the top of the screen showing the date and time, with a timer bubble beside it opened to show a reminder called check the oven, 24:58 left, and pause and cancel buttons" width="880">

</div>

## About

Windows has a voice assistant problem. Cortana is gone, Copilot is a chat window, and the built-in voice typing only types. Doing something simple by voice, like "set a timer for ten minutes" or "open Spotify and play something", means switching apps and clicking anyway.

Gizmo is a small assistant that stays out of the way until you hold a key. **Right Ctrl** is for commands: open and close apps, timers and reminders, media, volume and brightness, questions about the files you have selected. **Right Alt** is for dictation: talk, and Gizmo types into whatever app you're in, with punctuation and without the "um"s. Double-tap either key to keep listening hands-free, and tap it again to stop.

Everything Gizmo does shows in a notch at the top of the screen: what it heard, what it's doing, and the result. The same notch also handles music with synced lyrics, timers, live progress for downloads and copies, the calendar and your notifications. A macOS-style dock replaces the taskbar.

## How it works

| You do this | You get |
|---|---|
| Hold **Right Ctrl** and say "open Spotify" | Spotify opens, and the notch says so |
| Hold **Right Ctrl**: "remind me in 20 minutes to check the oven" | A ring bubble beside the notch counts down with the reminder's name |
| Hold **Right Alt** and talk | Your words are typed where the cursor is, tidied up |
| Double-tap **Right Alt** | Hands-free dictation until you tap it again |
| Select files in Explorer, hold **Right Ctrl**: "what's in these?" | A summary in the notch |
| Hover the notch | Music, calendar, timers, control center and file shelf |
| Hover the dock | Icons grow under the pointer, like on a Mac |

### Talking to Gizmo

While you hold a key, a dot sphere in the notch moves with your voice, so a dead microphone is obvious, and your words appear as you say them. Let go and Gizmo shows what it's doing, then the result.

<img src="docs/images/voice-command.png" alt="Three notch states for a command: listening while the words remind me in 20 minutes to check the oven appear, working on it with a dot loader, and done with a green tick saying I'll remind you in 20 min: check the oven" width="880">

Dictation works the same way with Right Alt. The text is cleaned up (no "um"s, proper punctuation, "scratch that" removes the last bit) and typed into whatever app has the cursor.

<img src="docs/images/voice-dictate.png" alt="Two notch states for dictation: listening with the words appearing, then typed with the finished sentence" width="880">

When a command clicks something on screen, like "click the Send button", a small cursor labelled **Gizmo** glides to the button first and shows a ripple where it clicks. Your own mouse doesn't move.

### Three ways to run it

The first time Gizmo starts, a short setup asks where the speech and the AI should run. You can change it later in **Settings › Gizmo › Engine**.

| Mode | Speech to text | Commands and tidying | Needs | Download |
|---|---|---|---|---|
| **Fully offline** | Whisper on your PC | A model in [Ollama](https://ollama.com) on your PC | A graphics card with 8 GB of video memory | About 6 GB |
| **Balanced** (default) | Whisper on your PC | [Groq](https://console.groq.com) | A free Groq key | 1.6 GB |
| **All online** | Groq's hosted Whisper | Groq | A free Groq key and internet | Nothing extra |

All online is the one for laptops without a graphics card: speech goes to Groq's Whisper and comes back as text, and the AI runs there too, so the laptop does almost no work. Gizmo never talks back out loud, so there's no text-to-speech in any mode.

<img src="docs/images/setup.png" alt="The setup screen asking how Gizmo should listen and think, with three cards: Fully offline, Balanced (recommended, selected) and All online" width="880">

## The notch

The notch sits at the top centre of the screen and grows when there's something to show.

**Timers** live in a small black bubble beside it, with a ring that empties as time runs out. Hover the bubble for the numbers, which roll like an odometer, plus pause and cancel. Open the notch to set one yourself: click the minutes or the seconds and type, so 150 minutes is just "150".

<img src="docs/images/timer-panel.png" alt="The open notch with a month calendar on the left and a timer on the right showing 05:00 with round start and reset buttons" width="880">

**Downloads, copies and installs** widen the notch a little and draw a bar along its bottom edge, even when the notch is closed. Hover it to see every task with its own bar.

<img src="docs/images/notch-tasks.png" alt="The notch listing three running tasks: copying 1,204 photos at 62%, ubuntu-24.04.iso at 812 MB, and Blender Setup at 31%" width="880">

- Explorer copies, moves, deletes and extracts show a real percent, wherever they happen.
- Installers with a standard progress bar (MSI, Inno Setup, NSIS and most others) show a percent too, and so do 7-Zip and WinRAR.
- Browser downloads show the size so far and the speed. Gizmo watches your Downloads folder, the Desktop and the folders Chrome, Brave, Edge and Vivaldi save to.

**Music** shows the album art and a live waveform of what's playing. The player has a progress bar you can drag, and the lyrics button opens time-synced lyrics from [LRCLIB](https://lrclib.net) next to it. Pin them and a single line of lyrics stays in the notch as the song plays.

**Notifications** from your apps show in the notch with the app's icon for a few seconds. They stay quiet during Do Not Disturb.

**Styles:** pick how the notch and dock are drawn in **Settings › Appearance**: Solid, Frosted Glass, Liquid Glass, Material You or **Siri Glass**. Siri Glass makes the notch black with a clear glass edge at the bottom. What's behind the notch, your wallpaper or the app you're in, shows through that edge, magnified into it like light through thick glass, with a rim that lights up as you speak. **Glass height** sets how far up the glass reaches. Turn on **Pill notch** to float the notch just below the top of the screen with all its corners rounded, in any style.

## Modes

A mode switches several things at once, like Samsung's Modes and Routines. Set them up in **Settings › Modes**, starting from a template (Study, Gaming, Work, Workout, Night) or a blank one.

When a mode starts, it can:
- turn on Windows' Do Not Disturb,
- open apps, websites, playlists, folders or files,
- close distracting apps, like Discord during study,
- set the volume and the brightness,
- end by itself after 25 minutes to 4 hours.

When it ends, it can close the apps it opened and put Do Not Disturb, volume and brightness back. Turn both off and only the mode's icon goes away.

Start one by voice with "start study mode", "let's begin valorant mode" or "gaming time", and end it with "I'm done studying" or "exit this mode". Each mode can have other names, so "valo" can start Valorant mode.

While a mode is on, its icon sits beside the date in the notch: click it twice to end the mode. A mode that ends by itself shows a bubble on the left of the notch instead, with its icon inside a ring that empties until the mode ends.

## The dock

<img src="docs/images/dock.png" alt="The dock at the bottom of the screen with Spotify magnified under the pointer and its neighbours slightly larger" width="880">

The dock replaces the taskbar. Icons near the pointer grow and push their neighbours aside, and an app you open bounces until it's ready. It also has window previews, unread badges, drag-to-reorder, pinned and running groups, and media controls in the preview. Magnification can be turned off in **Settings › Dock**.

## Getting started

### Install

1. Download **`Gizmo_1.2.0_x64-setup.exe`** from the [latest release](https://github.com/RudraSomaiya/gizmo/releases/latest).
2. Run it. The installer isn't code-signed yet, so Windows SmartScreen may warn you: choose **More info › Run anyway**.
3. Gizmo starts with the setup. Pick a mode, paste a free [Groq key](https://console.groq.com/keys) if the mode needs one, and you're done.

Gizmo needs Windows 10 22H2 or Windows 11, 64-bit. The voice engine comes with the installer, so you don't need Python.

**About the graphics card.** Speech on your PC (the offline and balanced modes) runs on an NVIDIA graphics card when there is one: Gizmo downloads NVIDIA's GPU library for it (about 400 MB, once) next to the speech model, so you don't need to install CUDA, and a sentence takes well under a second. Without an NVIDIA card speech runs on the processor, which takes a few seconds per sentence, so on such a laptop pick **All online**. The setup tells you which applies. The speech model (1.6 GB) downloads the first time it's needed, with a progress bar in the notch.

### Build from source

You need [Bun](https://bun.sh), [Rust](https://rustup.rs) and Python 3.12.

```powershell
git clone https://github.com/RudraSomaiya/gizmo.git
cd gizmo
bun install
bun run tauri build --no-bundle
```

The app is `src-tauri\target\release\gizmo.exe`. Then set up the voice engine:

```powershell
cd voice
py -3.12 -m venv .venv
.venv\Scripts\pip install -r requirements.txt
.venv\Scripts\python make_exe.py     # optional: shows "Gizmo" instead of "Python" in Task Manager
```

Start everything with `voice\start-voice.vbs`. To build the installer like the release does, freeze the voice engine with `.venv\Scripts\pyinstaller gizmo-voice.spec` and run `bun run tauri build --config src-tauri/tauri.release.conf.json`. Pushing a `v*` tag runs the same steps on GitHub Actions and publishes the release.

## Privacy

- **Fully offline:** nothing about your voice or your commands leaves the PC.
- **Balanced:** the audio stays on your PC. The text of a command or a dictation goes to Groq to be understood or tidied.
- **All online:** the audio of each key press goes to Groq to be turned into text.
- The Groq key is kept in Windows Credential Manager, not in a file.
- Music lyrics send only the song's title, artist and length to LRCLIB.
- Gizmo has no account, no analytics and no telemetry.

## Project layout

```
gizmo/
├── src/                  The notch, dock and Settings (React + framer-motion)
│   ├── App.tsx           The notch: modes, music, timers, progress, voice view
│   ├── Dock.tsx          The dock, with dockMagnify.ts for the magnification
│   ├── components/       TimerBubble, ProgressStrip, MusicLyrics, VoicePanel, NotchClock…
│   └── settings/         Settings pages and the setup wizard
├── src-tauri/            The Rust host: windows, Windows APIs, media, audio, agent API
├── voice/                The voice engine (Python)
│   ├── core.py           Hotkeys, recording, the pipeline from speech to action
│   ├── stt.py            Speech to text: local Whisper worker or Groq
│   ├── llm.py, brain.py  Understanding commands: Groq or Ollama, with tool calling
│   ├── tools.py          What Gizmo can do: apps, timers, media, files, system
│   ├── progress.py       Downloads, copies and installs for the notch
│   ├── engine.py         Keeps the chosen mode's models ready
│   └── gizmo_voice.py    Entry point of the installed voice engine (gizmo-voice.spec)
└── docs/                 Images and extra documentation
```

## Known limitations

- Windows only, and the voice keys are fixed to Right Ctrl and Right Alt for now.
- A download you save to a folder by hand, outside the ones listed above, doesn't show progress. Browsers don't say how big a download will be, so downloads never show a percent.
- The offline mode needs Ollama installed separately, and a model with tool calling (Qwen 2.5 or Llama 3.2 work).
- The installer isn't code-signed yet, so Windows SmartScreen warns the first time (More info › Run anyway).
- While the notch is open in Siri Glass, it doesn't show in screenshots or screen sharing: Gizmo leaves it out of screen capture so its glass can show what's behind it. Idle, and in every other style, it shows as normal.
- Automatic updates start with 1.0.3. If you have 1.0.0, 1.0.1 or 1.0.2, install 1.0.3 by hand once; after that Gizmo updates itself.

## License

Based on [Nectar](https://github.com/kua8/Nectar) by kua8 (a fork of [Bloom](https://github.com/SehajveerSingh2005/bloom) by Sehajveer Singh), rebuilt and extended into Gizmo by [RudraSomaiya](https://github.com/RudraSomaiya). Copyright © 2026 RudraSomaiya. Free software under the [GNU GPL v3](LICENSE).

[badge-tauri]: https://img.shields.io/badge/Tauri-2-24C8DB?logo=tauri&logoColor=white
[badge-rust]: https://img.shields.io/badge/Rust-stable-000000?logo=rust&logoColor=white
[badge-react]: https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black
[badge-python]: https://img.shields.io/badge/Python-3.12-3776AB?logo=python&logoColor=white
[badge-windows]: https://img.shields.io/badge/Windows-10%20%7C%2011-0078D6?logo=windows&logoColor=white
[badge-license]: https://img.shields.io/badge/License-GPL--3.0-blue
[link-tauri]: https://tauri.app
[link-rust]: https://www.rust-lang.org
[link-react]: https://react.dev
[link-python]: https://www.python.org
[link-windows]: https://www.microsoft.com/windows
