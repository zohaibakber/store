!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "LogicLib.nsh"
!include "x64.nsh"
!include "WordFunc.nsh"

!ifndef APP_VERSION
  !define APP_VERSION "0.4.0"
!endif
!ifndef STAGE_DIR
  !define STAGE_DIR "stage"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "Tabaaq-Windows-${APP_VERSION}-Setup.exe"
!endif
!ifndef APP_ICON
  !define APP_ICON "${STAGE_DIR}\tabaaq.ico"
!endif

!define APP_ID "com.tabaaq.desktop"
!define APP_GUID "94f3774a-2414-5f16-9295-880bf3d40545"
!define PRODUCT_NAME "Tabaaq"
!define APP_FILENAME "tabaaq"
!define APP_EXECUTABLE_FILENAME "tabaaq.exe"
!define UNINSTALL_FILENAME "Uninstall tabaaq.exe"
!define COMPANY_NAME "Zohaib Akber"
!define APP_DESCRIPTION "Tabaaq inventory desktop app"
!define INSTALL_REGISTRY_KEY "Software\${APP_GUID}"
!define UNINSTALL_REGISTRY_KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\${APP_GUID}"

Name "${PRODUCT_NAME}"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\${APP_FILENAME}"
Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma
ShowInstDetails nevershow
ShowUninstDetails nevershow
BrandingText "${PRODUCT_NAME} ${APP_VERSION}"

!define MUI_ICON "${APP_ICON}"
!define MUI_UNICON "${APP_ICON}"
!define MUI_ABORTWARNING

Var isUpdated
Var isForceRun
Var keepShortcuts
Var prevInstallDir

!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_LEAVE DirectoryLeave
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Function DirectoryLeave
  StrLen $0 $INSTDIR
  ${If} $0 > 0
    StrCpy $1 $INSTDIR 1 -1
    ${If} $1 == "\"
      IntOp $0 $0 - 1
      StrCpy $INSTDIR $INSTDIR $0
    ${EndIf}
  ${EndIf}
  StrCpy $2 $INSTDIR "" -7
  ${If} $2 != "\${APP_FILENAME}"
    StrCpy $INSTDIR "$INSTDIR\${APP_FILENAME}"
  ${EndIf}
FunctionEnd

!macro ParseCommandLine
  StrCpy $isUpdated "0"
  StrCpy $isForceRun "0"
  ${GetParameters} $R0

  ClearErrors
  ${GetOptions} $R0 "--updated" $R1
  ${IfNot} ${Errors}
    StrCpy $isUpdated "1"
  ${EndIf}

  ClearErrors
  ${GetOptions} $R0 "--force-run" $R1
  ${IfNot} ${Errors}
    StrCpy $isForceRun "1"
  ${EndIf}
!macroend

!macro ParseDParameter
  ${GetParameters} $R0
  StrLen $R1 $R0
  IntOp $R1 $R1 - 2
  StrCpy $R2 0
  ${DoWhile} $R2 <= $R1
    StrCpy $R3 $R0 3 $R2
    ${If} $R3 == "/D="
    ${OrIf} $R3 == "/d="
      IntOp $R2 $R2 + 3
      StrCpy $INSTDIR $R0 "" $R2
      ${Break}
    ${EndIf}
    IntOp $R2 $R2 + 1
  ${Loop}
!macroend

!macro IsAppRunning outVar
  nsExec::ExecToStack 'cmd /c tasklist /FI "IMAGENAME eq ${APP_EXECUTABLE_FILENAME}" /NH | find /I "${APP_EXECUTABLE_FILENAME}" >nul'
  Pop ${outVar}
  Pop $1
!macroend

!macro StopRunningApp
  StrCpy $R4 0
  ${DoWhile} $R4 < 20
    !insertmacro IsAppRunning $0
    ${If} $0 != 0
      ${Break}
    ${EndIf}
    Sleep 500
    IntOp $R4 $R4 + 1
  ${Loop}
  !insertmacro IsAppRunning $0
  ${If} $0 == 0
    nsExec::ExecToStack 'taskkill /F /IM "${APP_EXECUTABLE_FILENAME}"'
    Pop $0
    Pop $1
    Sleep 500
  ${EndIf}
!macroend

!macro CleanOldElectronFiles
  StrLen $0 $INSTDIR
  ${If} $0 > 3
    ${If} $INSTDIR == $prevInstallDir
    ${OrIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ${OrIf} ${FileExists} "$INSTDIR\${UNINSTALL_FILENAME}"
      ${If} ${FileExists} "$INSTDIR\resources\app.asar"
        RMDir /r "$INSTDIR\resources"
        RMDir /r "$INSTDIR\locales"
      ${EndIf}
      Delete "$INSTDIR\chrome_100_percent.pak"
      Delete "$INSTDIR\chrome_200_percent.pak"
      Delete "$INSTDIR\resources.pak"
      Delete "$INSTDIR\v8_context_snapshot.bin"
      Delete "$INSTDIR\snapshot_blob.bin"
      Delete "$INSTDIR\icudtl.dat"
      Delete "$INSTDIR\ffmpeg.dll"
      Delete "$INSTDIR\d3dcompiler_47.dll"
      Delete "$INSTDIR\libEGL.dll"
      Delete "$INSTDIR\libGLESv2.dll"
      Delete "$INSTDIR\vk_swiftshader.dll"
      Delete "$INSTDIR\vk_swiftshader_icd.json"
      Delete "$INSTDIR\vulkan-1.dll"
      Delete "$INSTDIR\LICENSE.electron.txt"
      Delete "$INSTDIR\LICENSES.chromium.html"
      Delete "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      Delete "$INSTDIR\${UNINSTALL_FILENAME}"
    ${EndIf}
  ${EndIf}
!macroend

Function .onInit
  ${If} ${RunningX64}
    SetRegView 64
  ${Else}
    MessageBox MB_OK|MB_ICONEXCLAMATION "Tabaaq requires 64-bit Windows."
    Quit
  ${EndIf}

  SetShellVarContext current
  !insertmacro ParseCommandLine

  ReadRegStr $prevInstallDir HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
  ${If} $prevInstallDir != ""
    StrCpy $INSTDIR $prevInstallDir
  ${Else}
    StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP_FILENAME}"
  ${EndIf}

  !insertmacro ParseDParameter

  StrCpy $keepShortcuts "0"
  ${If} $isUpdated == "1"
    ReadRegStr $1 HKCU "${INSTALL_REGISTRY_KEY}" "KeepShortcuts"
    ${If} $1 == "true"
      StrCpy $keepShortcuts "1"
    ${EndIf}
  ${EndIf}
FunctionEnd

Section "Install"
  !insertmacro StopRunningApp
  !insertmacro CleanOldElectronFiles

  SetOutPath "$INSTDIR"
  File /r "${STAGE_DIR}\*.*"

  WriteUninstaller "$INSTDIR\${UNINSTALL_FILENAME}"

  WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" "KeepShortcuts" "true"
  WriteRegStr HKCU "${INSTALL_REGISTRY_KEY}" "ShortcutName" "${PRODUCT_NAME}"

  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayName" "${PRODUCT_NAME} ${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "DisplayIcon" "$INSTDIR\tabaaq.ico"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "Publisher" "${COMPANY_NAME}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "Comments" "${APP_DESCRIPTION}"
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "UninstallString" '"$INSTDIR\${UNINSTALL_FILENAME}" /currentuser'
  WriteRegStr HKCU "${UNINSTALL_REGISTRY_KEY}" "QuietUninstallString" '"$INSTDIR\${UNINSTALL_FILENAME}" /currentuser /S'
  WriteRegDWORD HKCU "${UNINSTALL_REGISTRY_KEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNINSTALL_REGISTRY_KEY}" "NoRepair" 1

  ${GetSize} "$INSTDIR" "/S=0K" $0 $1 $2
  IntFmt $0 "0x%08X" $0
  WriteRegDWORD HKCU "${UNINSTALL_REGISTRY_KEY}" "EstimatedSize" "$0"

  ${If} $keepShortcuts == "0"
    CreateShortCut "$SMPROGRAMS\${PRODUCT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\tabaaq.ico" 0 "" "" "${APP_DESCRIPTION}"
    CreateShortCut "$DESKTOP\${PRODUCT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\tabaaq.ico" 0 "" "" "${APP_DESCRIPTION}"
  ${Else}
    ${If} ${FileExists} "$SMPROGRAMS\${PRODUCT_NAME}.lnk"
      CreateShortCut "$SMPROGRAMS\${PRODUCT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\tabaaq.ico" 0 "" "" "${APP_DESCRIPTION}"
    ${EndIf}
    ${If} ${FileExists} "$DESKTOP\${PRODUCT_NAME}.lnk"
      CreateShortCut "$DESKTOP\${PRODUCT_NAME}.lnk" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "" "$INSTDIR\tabaaq.ico" 0 "" "" "${APP_DESCRIPTION}"
    ${EndIf}
  ${EndIf}

  System::Call 'shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'

  ${If} ${Silent}
  ${AndIf} $isForceRun == "1"
    Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --updated'
  ${EndIf}
SectionEnd

Function un.onInit
  ${If} ${RunningX64}
    SetRegView 64
  ${EndIf}
  SetShellVarContext current
FunctionEnd

Section "Uninstall"
  !insertmacro StopRunningApp
  SetOutPath "$TEMP"

  Delete "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
  Delete "$INSTDIR\tabaaq.ico"
  Delete "$INSTDIR\vcruntime140.dll"
  Delete "$INSTDIR\${UNINSTALL_FILENAME}"
  Delete "$INSTDIR\fonts\Inter-Regular.ttf"
  Delete "$INSTDIR\fonts\Inter-Medium.ttf"
  Delete "$INSTDIR\fonts\GeistMono-Regular.ttf"
  Delete "$INSTDIR\fonts\Bullets.ttf"
  RMDir "$INSTDIR\fonts"
  RMDir "$INSTDIR"

  Delete "$SMPROGRAMS\${PRODUCT_NAME}.lnk"
  Delete "$DESKTOP\${PRODUCT_NAME}.lnk"
  DeleteRegKey HKCU "${UNINSTALL_REGISTRY_KEY}"
  DeleteRegKey HKCU "${INSTALL_REGISTRY_KEY}"
  System::Call 'shell32::SHChangeNotify(i 0x8000000, i 0, i 0, i 0)'
SectionEnd
