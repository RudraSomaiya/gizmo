**Fixes for the voice keys, speech on PCs without an NVIDIA card, other languages, and updates.**

- **Voice keys on non-English keyboards:** on German, French, Spanish and Italian keyboards, Right Ctrl (and on French and Spanish keyboards also Right Alt) did nothing, because Windows names those keys in the keyboard's language. Gizmo now recognises them on any keyboard layout.
- **PCs without an NVIDIA graphics card:** speech on the processor takes 8 seconds or more each time you talk, so setup now picks and recommends **All online** on these PCs, and Gizmo no longer downloads the 1.6 GB speech model there unless you choose it. If you do run speech on the processor, the live preview is off, so it no longer holds up your final text.
- **Speech language:** speech was always recognised as English. It now follows Gizmo's language, and you can pick another one, or let Gizmo detect it, in **Settings › Voice › Speech language**.
- **Updates on shared networks:** on a campus, office or mobile network, update checks could run into GitHub's request limit and wrongly say Gizmo was up to date. They no longer use that limited service.
- **Voice engine:** if it crashes, Gizmo restarts it. If it can't run at all (for example, your antivirus blocked it), the notch tells you, instead of the voice keys silently doing nothing.
- **NVIDIA laptops where the graphics card can't run speech** (an old driver, or too little video memory): the speech model no longer reloads every minute.
- **Crash protection:** if a window hits an error, it reloads instead of going blank. If the dock keeps failing, it turns itself off and gives the Windows taskbar back.
- **Privacy:** Gizmo's voice log no longer records what you say or what it types, only lengths and timings. Older logs are cleared once.
- **Memory saver:** it now trims only Gizmo's own memory, once each time you go idle. Before, it also trimmed the apps you opened from the dock every few seconds, which made them slower.
- **Dock:** the full-width bar for maximized windows is off by default (the 1.2.2 notes said otherwise).
- **Siri Glass is now called Lens.** Nothing else about it changed.

**Updating:** from 1.0.3 or later, open **Settings › About** and click **Update**, or let Auto-update install it after a day. From 1.0.0–1.0.2, download the installer below once.

**Install:** download `Gizmo_1.2.3_x64-setup.exe` below and run it. The installer isn't code-signed yet, so Windows SmartScreen may warn you: choose **More info › Run anyway**.
