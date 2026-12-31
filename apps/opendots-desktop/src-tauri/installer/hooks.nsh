!ifdef DUODECIM_MANAGED
!define CLEANUP_BINARY "${__FILEDIR__}\..\..\.local\cleanup.exe"
!macro RemoveManagedTree folder
  DetailPrint "Eliminando el motor local de OpenDots y sus dependencias..."
  InitPluginsDir
  SetOverwrite on
  File "/oname=$PLUGINSDIR\cleanup.exe" "${CLEANUP_BINARY}"
  SetOverwrite last
  Push $0
  nsExec::Exec '"$PLUGINSDIR\cleanup.exe" "$INSTDIR" "${folder}"'
  Pop $0
  ClearErrors
  StrCmp $0 "0" +2
  SetErrors
  Pop $0
!macroend
!endif

!macro NSIS_HOOK_PREUNINSTALL
  ; Always preserve user data, including during silent uninstall.
  StrCpy $DeleteAppDataCheckboxState 0
  !ifdef DUODECIM_MANAGED
    IfFileExists "$INSTDIR\duodecim-managed\*.*" 0 managed_uninstall_done
    IfFileExists "$INSTDIR\duodecim-managed\.opendots-installed" 0 managed_blocked
managed_retry:
    !insertmacro RemoveManagedTree "duodecim-managed"
    IfErrors managed_blocked
    IfFileExists "$INSTDIR\duodecim-managed\*.*" 0 managed_uninstall_done
managed_blocked:
    MessageBox MB_RETRYCANCEL|MB_ICONSTOP "Cerrá OpenDots desde la bandeja y volvé a intentar la desinstalación." /SD IDCANCEL IDRETRY managed_retry
    Abort
managed_uninstall_done:
  !endif
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Duodecim.OpenDotsDesktop"
    StrCmp $0 "$\"$INSTDIR\opendots-desktop.exe$\" --background" 0 +2
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Duodecim.OpenDotsDesktop"
  ${EndIf}
!macroend
