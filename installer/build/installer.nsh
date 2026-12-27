; Gizmo's additions to Tauri's NSIS installer, wired in through
; `bundle.windows.nsis.installerHooks` in tauri.conf.json. Tauri's own template
; still does the real install and uninstall; this file adds:
;
; - a dark installer window with small mac-style window buttons,
; - an upgrade path from 1.0.0-1.0.2, whose uninstaller entry pointed at gizmo.exe,
; - stopping Gizmo and its voice engine properly before files are replaced or removed,
; - removing the voice data and the logon task on uninstall.

!include LogicLib.nsh

; WinMessages.nsh (already included by Tauri's template) doesn't define these.
!define WS_CHILD_VAL   0x40000000
!define WS_VISIBLE_VAL 0x10000000
!define BS_FLAT_VAL    0x00008000

!define WS_SYSMENU_VAL  0x00080000
!define GWL_STYLE_VAL   -16
!define SW_MINIMIZE_VAL 6
!define SWP_FLAGS       0x0027 ; SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_FRAMECHANGED

!define GIZMO_BG       "0B0D13"
!define GIZMO_TEXT     "FFFFFF"
!define GIZMO_CLOSE    "FF5F57"
!define GIZMO_MINIMIZE "FEBC2E"
!define GIZMO_DECOR    "28C840"

!define MUI_BGCOLOR   ${GIZMO_BG}
!define MUI_TEXTCOLOR ${GIZMO_TEXT}

; Runs once when the installer window is created, before any page shows.
!define MUI_CUSTOMFUNCTION_GUIINIT GizmoGuiInit

Function GizmoGuiInit
  ; Versions 1.0.0-1.0.2 registered "gizmo.exe --uninstall" as the uninstaller. Tauri's
  ; "uninstall before installing" step can't use that, so drop it: the page is then
  ; skipped and this install writes a proper uninstaller over the old files.
  ReadRegStr $0 SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\Gizmo" "UninstallString"
  StrCpy $1 $0 "" -11
  ${If} $1 == "--uninstall"
    DeleteRegValue SHCTX "Software\Microsoft\Windows\CurrentVersion\Uninstall\Gizmo" "UninstallString"
  ${EndIf}

  System::Call 'user32::GetWindowLongW(i $HWNDPARENT, i ${GWL_STYLE_VAL}) i .r0'
  IntOp $0 $0 & ~${WS_SYSMENU_VAL}
  System::Call 'user32::SetWindowLongW(i $HWNDPARENT, i ${GWL_STYLE_VAL}, i r0)'
  System::Call 'user32::SetWindowPos(i $HWNDPARENT, i 0, i 0, i 0, i 0, i 0, i ${SWP_FLAGS})'

  SetCtlColors $HWNDPARENT "${GIZMO_TEXT}" "${GIZMO_BG}"

  ; Three 14x14 squares in the top-left, 8px apart, 12px from the corner.
  nsDialogs::CreateControl "BUTTON" ${WS_CHILD_VAL}|${WS_VISIBLE_VAL}|${BS_FLAT_VAL} 0 12 12 14 14 ""
  Pop $R0
  SetCtlColors $R0 "${GIZMO_CLOSE}" "${GIZMO_CLOSE}"
  GetFunctionAddress $R1 GizmoCloseClick
  nsDialogs::OnClick $R0 $R1

  nsDialogs::CreateControl "BUTTON" ${WS_CHILD_VAL}|${WS_VISIBLE_VAL}|${BS_FLAT_VAL} 0 34 12 14 14 ""
  Pop $R2
  SetCtlColors $R2 "${GIZMO_MINIMIZE}" "${GIZMO_MINIMIZE}"
  GetFunctionAddress $R3 GizmoMinimizeClick
  nsDialogs::OnClick $R2 $R3

  ; Decorative only: a fixed-size wizard has nothing to maximize.
  nsDialogs::CreateControl "BUTTON" ${WS_CHILD_VAL}|${WS_VISIBLE_VAL}|${BS_FLAT_VAL} 0 56 12 14 14 ""
  Pop $R4
  SetCtlColors $R4 "${GIZMO_DECOR}" "${GIZMO_DECOR}"
  EnableWindow $R4 0
FunctionEnd

Function GizmoCloseClick
  Quit
FunctionEnd

Function GizmoMinimizeClick
  System::Call 'user32::ShowWindow(i $HWNDPARENT, i ${SW_MINIMIZE_VAL})'
FunctionEnd

; The voice engine (GizmoVoice.exe and its speech worker) runs from $INSTDIR\voice and
; keeps its files locked. Stop only the copies running from this install folder.
!macro GizmoStopVoice
  nsExec::Exec `powershell -NoProfile -NonInteractive -Command "Get-Process GizmoVoice,GizmoSpeech -ErrorAction SilentlyContinue | Where-Object { $$_.Path -like '$INSTDIR\*' } | Stop-Process -Force"`
  Pop $0
!macroend

!macro NSIS_HOOK_PREINSTALL
  ; Installing over a running Gizmo: ask it to close properly first, so it gives the taskbar back
  ; and its voice watchdog doesn't restart the engine we're about to replace. (When the updater
  ; runs this, Gizmo has already closed and --quit returns at once.)
  ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    nsExec::Exec `"$INSTDIR\${MAINBINARYNAME}.exe" --quit`
    Pop $0
  ${EndIf}
  !insertmacro GizmoStopVoice
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Lets Gizmo's updater know whether this is a per-user or all-users install.
  FileOpen $0 "$INSTDIR\.install-scope" w
  ${If} $MultiUser.InstallMode == "AllUsers"
    FileWrite $0 "all-users"
  ${Else}
    FileWrite $0 "user"
  ${EndIf}
  FileClose $0
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Ask Gizmo to close itself, so it gives the Windows taskbar back. A forced stop
  ; (what the uninstaller does next if Gizmo is still running) would leave it hidden.
  ${If} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    nsExec::Exec `"$INSTDIR\${MAINBINARYNAME}.exe" --quit`
    Pop $0
  ${EndIf}
  !insertmacro GizmoStopVoice
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    nsExec::Exec `schtasks /delete /tn "Gizmo" /f`
    Pop $0
    Delete "$INSTDIR\.install-scope"
    RMDir /r "$INSTDIR\voice"
    RMDir "$INSTDIR"
    ; "Delete the application data" also removes the speech model, the GPU library
    ; and the voice settings (about 2 GB).
    ${If} $DeleteAppDataCheckboxState = 1
      SetShellVarContext current
      RMDir /r "$LOCALAPPDATA\GizmoVoice"
    ${EndIf}
  ${EndIf}
!macroend
