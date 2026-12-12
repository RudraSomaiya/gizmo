Automatic updates, and an uninstaller that really uninstalls.

- **Automatic updates are on.** Gizmo checks once a day and shows when a new version is out; you can update from Settings › About, or turn on Auto-update there. If you have 1.0.0, 1.0.1 or 1.0.2, install this version by hand once; after that Gizmo updates itself.
- **Uninstalling works properly.** Uninstalling closes Gizmo and its voice engine first, gives the Windows taskbar back, and removes the whole Gizmo folder. Tick "Delete the application data" to also remove the speech model and GPU library (about 2 GB).
- **No more "Nectar" leftovers.** The extra "Nectar" entry in Windows Settings › Apps is removed, the start-with-Windows task is now called Gizmo, and Gizmo's data folder is now `%APPDATA%\com.rudrasomaiya.gizmo`. Your settings are copied over automatically.

**Install:** download `Gizmo_1.0.3_x64-setup.exe` below and run it. The installer isn't code-signed yet, so Windows SmartScreen may warn you: choose **More info › Run anyway**.
