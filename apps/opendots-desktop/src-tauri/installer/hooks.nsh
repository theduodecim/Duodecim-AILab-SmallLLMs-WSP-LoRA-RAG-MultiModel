!macro NSIS_HOOK_PREUNINSTALL
  ; Always preserve user data, including during silent uninstall.
  StrCpy $DeleteAppDataCheckboxState 0
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ${If} $UpdateMode <> 1
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Duodecim.OpenDotsDesktop"
    StrCmp $0 "$\"$INSTDIR\opendots-desktop.exe$\" --background" 0 +2
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Duodecim.OpenDotsDesktop"
  ${EndIf}
!macroend
