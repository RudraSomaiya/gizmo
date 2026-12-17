**A fix for dictation and commands getting stuck on "Loading the speech model".**

- **Speech model:** tapping the key quickly (for example a double tap to latch dictation) could start several copies of the speech engine at once. They all loaded the model onto the graphics card together, ran out of memory, and none of them finished, so Gizmo stayed on "Loading the speech model". Now only one copy starts, and the others wait for it.
- **Speech engine that fails to load** now closes, so the next key press starts a fresh one instead of failing again.
- **Fixed dock:** the space kept free at the bottom of the screen is now exactly the dock's height (plus the float gap), not a few pixels more. When a window is maximized, the dock becomes a thin full-width bar by default, so there's no empty dark strip beside it. You can turn this off in **Settings › Dock**.

**Updating:** from 1.0.3 or later, open **Settings › About** and click **Update**, or let Auto-update install it after a day. From 1.0.0–1.0.2, download the installer below once.

**Install:** download `Gizmo_1.2.2_x64-setup.exe` below and run it. The installer isn't code-signed yet, so Windows SmartScreen may warn you: choose **More info › Run anyway**.
