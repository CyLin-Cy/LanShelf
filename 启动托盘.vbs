' ===============================================================
'  Lan Shelf - tray launcher, starts with NO console window.
'
'  This file is ASCII-only ON PURPOSE. Windows Script Host reads .vbs
'  using the system ANSI code page, so non-ASCII text here is unsafe.
'  All Chinese messages live in tray.ps1 / server.js, which are UTF-8.
'
'  Double-click this file to start the browser in the background and
'  put its icon in the Windows notification area (system tray).
' ===============================================================
Option Explicit

Dim fso, sh, base, cmd

Set fso = CreateObject("Scripting.FileSystemObject")
Set sh  = CreateObject("WScript.Shell")

base = fso.GetParentFolderName(WScript.ScriptFullName)

cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ _
      & base & "\tray.ps1"""

' Window style 0 = hidden, False = do not wait for it to finish.
sh.Run cmd, 0, False
