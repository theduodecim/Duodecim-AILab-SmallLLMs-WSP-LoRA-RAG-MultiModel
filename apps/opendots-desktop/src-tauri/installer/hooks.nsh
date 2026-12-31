; Avoid appending tens of thousands of DeleteFile entries to the NSIS UI.
; Only pass literal directory names from the managed installer.
!macro RemoveManagedTree folder
  DetailPrint "Eliminando el motor de OpenDots y sus dependencias..."
  SetDetailsPrint none
  RMDir /r "$INSTDIR\${folder}"
  SetDetailsPrint both
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Always preserve user data, including during silent uninstall.
  StrCpy $DeleteAppDataCheckboxState 0
  !ifdef DUODECIM_MANAGED
    IfFileExists "$INSTDIR\duodecim-managed\.opendots-installed" 0 managed_uninstall_done
    !insertmacro RemoveManagedTree "duodecim-managed"
    IfFileExists "$INSTDIR\duodecim-managed\*.*" 0 managed_uninstall_done
    MessageBox MB_ICONSTOP "Cerrá OpenDots desde la bandeja y volvé a intentar la desinstalación." /SD IDOK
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
