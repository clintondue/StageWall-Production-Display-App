; Windows installer for StageWall Production / StageWall Display (built by build-windows.sh with makensis).
; makensis -DNAME="StageWall Display" -DSRC=<app folder> -DOUTFILE=<setup.exe> -DVERSION=1.0.0 [-DDISPLAY] setup.nsi
; StageWall Production's installer also carries StageWall Display's (-DDISPLAYSETUP=<its setup.exe>) and installs both.
Unicode true
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "Sections.nsh"

Name "${NAME}"
OutFile "${OUTFILE}"
InstallDir "$PROGRAMFILES64\${NAME}"
InstallDirRegKey HKLM "Software\${NAME}" "InstallDir"
RequestExecutionLevel admin
SetCompressor /SOLID lzma
BrandingText "${NAME} ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "FileDescription" "${NAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "CompanyName" "Clinton Due"
VIAddVersionKey "LegalCopyright" "Copyright 2026 Clinton Due"

; signed builds (build-windows.sh with WIN_SIGN): the uninstaller is signed before it goes in. A failed signature stops the build
!ifdef SIGNER
  !uninstfinalize '"${SIGNER}" sign "%1"' = 0
!endif

!define MUI_ICON "StageWall.ico"
!define MUI_UNICON "StageWall.ico"
!define MUI_ABORTWARNING
!ifdef DISPLAY
  !define MUI_WELCOMEPAGE_TEXT "This installs ${NAME}, the display-computer app for StageWall Production.$\r$\n$\r$\nIt finds the StageWall Production Director on your network, downloads the show and shows the output screens the Director assigns to this PC's displays, in sync.$\r$\n$\r$\nClick Next to continue."
!else
  !define MUI_WELCOMEPAGE_TEXT "This installs ${NAME}, the Virtual Stage and Wall Patch app for LED screens, together with StageWall Display, which plays the outputs on this PC's own displays and can keep the show running when Production is closed.$\r$\n$\r$\nClick Next to continue."
!endif
; started through Explorer, so it runs as the normal user: Windows doesn't let files be dragged from
; Explorer into a program that runs as administrator (which this installer does)
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION StartApp
!define MUI_FINISHPAGE_RUN_TEXT "Start ${NAME} now"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_COMPONENTS
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function StartApp
  Exec '"$WINDIR\explorer.exe" "$INSTDIR\${NAME}.exe"'
FunctionEnd

Section "${NAME} (required)" SecApp
  SectionIn RO
  ; always in a folder of its own, also when another one was typed: the uninstaller removes the whole folder
  ${GetFileName} "$INSTDIR" $R0
  StrCmp $R0 "${NAME}" +2
    StrCpy $INSTDIR "$INSTDIR\${NAME}"
  ; close a running copy so its files can be replaced
  nsExec::Exec 'taskkill /F /IM "${NAME}.exe"'
  Sleep 500
  SetOutPath "$INSTDIR"
  File /r "${SRC}\*.*"
  File "StageWall.ico"
  WriteRegStr HKLM "Software\${NAME}" "InstallDir" "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall ${NAME}.exe"
  CreateDirectory "$SMPROGRAMS\${NAME}"
  CreateShortcut "$SMPROGRAMS\${NAME}\${NAME}.lnk" "$INSTDIR\${NAME}.exe" "" "$INSTDIR\StageWall.ico"
  CreateShortcut "$SMPROGRAMS\${NAME}\Uninstall ${NAME}.lnk" "$INSTDIR\Uninstall ${NAME}.exe"
  ; Windows Firewall: let it talk on private networks (finding the Director, the show, the clock)
  nsExec::Exec 'netsh advfirewall firewall delete rule name="${NAME}"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="${NAME}" dir=in action=allow program="$INSTDIR\${NAME}.exe" enable=yes profile=private,domain'
  nsExec::Exec 'netsh advfirewall firewall delete rule name="${NAME} NDI"'
  nsExec::Exec 'netsh advfirewall firewall add rule name="${NAME} NDI" dir=in action=allow program="$INSTDIR\resources\app\bin\swndi.exe" enable=yes profile=private,domain'
  ; Add/Remove Programs
  !define UNINST "Software\Microsoft\Windows\CurrentVersion\Uninstall\${NAME}"
  WriteRegStr HKLM "${UNINST}" "DisplayName" "${NAME}"
  WriteRegStr HKLM "${UNINST}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKLM "${UNINST}" "Publisher" "Clinton Due"
  ; refresh Windows' stored icons, so an update doesn't keep showing the old one
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
  WriteRegStr HKLM "${UNINST}" "DisplayIcon" "$INSTDIR\StageWall.ico"
  WriteRegStr HKLM "${UNINST}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKLM "${UNINST}" "UninstallString" '"$INSTDIR\Uninstall ${NAME}.exe"'
  WriteRegDWORD HKLM "${UNINST}" "NoModify" 1
  WriteRegDWORD HKLM "${UNINST}" "NoRepair" 1
  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  WriteRegDWORD HKLM "${UNINST}" "EstimatedSize" $0
SectionEnd

Section "Desktop shortcut" SecDesk
  CreateShortcut "$DESKTOP\${NAME}.lnk" "$INSTDIR\${NAME}.exe" "" "$INSTDIR\StageWall.ico"
SectionEnd

!ifdef DISPLAYSETUP
Section "StageWall Display (required)" SecBoth
  SectionIn RO
  DetailPrint "Installing StageWall Display..."
  SetOutPath "$PLUGINSDIR"
  File "/oname=StageWall Display Setup.exe" "${DISPLAYSETUP}"
  ; quietly, with its own shortcuts and its own entry in Installed apps. On Production's computer it isn't set to start with Windows
  ClearErrors
  ExecWait '"$PLUGINSDIR\StageWall Display Setup.exe" /S /WITHPRODUCTION' $0
  IfErrors +2
  StrCmp $0 0 +2
    MessageBox MB_OK|MB_ICONEXCLAMATION "StageWall Production is installed, but StageWall Display couldn't be installed. Please run StageWall Display Setup." /SD IDOK
  SetOutPath "$INSTDIR"
SectionEnd
!endif

!ifdef DISPLAY
Section "Start automatically when Windows starts" SecStart
  SetShellVarContext all
  CreateShortcut "$SMSTARTUP\${NAME}.lnk" "$INSTDIR\${NAME}.exe" "" "$INSTDIR\StageWall.ico"
  SetShellVarContext current
SectionEnd

; installed by StageWall Production's setup: don't add it to Windows' startup (one that is already there stays)
Function .onInit
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/WITHPRODUCTION" $R1
  IfErrors done
  !insertmacro UnselectSection ${SecStart}
  done:
FunctionEnd
!endif

Section "Uninstall"
  nsExec::Exec 'taskkill /F /IM "${NAME}.exe"'
  Sleep 500
  nsExec::Exec 'netsh advfirewall firewall delete rule name="${NAME}"'
  nsExec::Exec 'netsh advfirewall firewall delete rule name="${NAME} NDI"'
  Delete "$DESKTOP\${NAME}.lnk"
  SetShellVarContext all
  Delete "$SMSTARTUP\${NAME}.lnk"
  SetShellVarContext current
  RMDir /r "$SMPROGRAMS\${NAME}"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKLM "Software\Microsoft\Windows\CurrentVersion\Uninstall\${NAME}"
  DeleteRegKey HKLM "Software\${NAME}"
SectionEnd

LangString DESC_App ${LANG_ENGLISH} "The app itself."
LangString DESC_Desk ${LANG_ENGLISH} "A shortcut on the desktop."
!insertmacro MUI_FUNCTION_DESCRIPTION_BEGIN
  !insertmacro MUI_DESCRIPTION_TEXT ${SecApp} $(DESC_App)
  !insertmacro MUI_DESCRIPTION_TEXT ${SecDesk} $(DESC_Desk)
!ifdef DISPLAY
  !insertmacro MUI_DESCRIPTION_TEXT ${SecStart} "Opens ${NAME} when this PC starts, so it's ready for the Director without anyone touching it."
!endif
!ifdef DISPLAYSETUP
  !insertmacro MUI_DESCRIPTION_TEXT ${SecBoth} "Plays the outputs on this PC's displays, and keeps playing when Production is closed. Installed as its own app."
!endif
!insertmacro MUI_FUNCTION_DESCRIPTION_END
