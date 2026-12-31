!define DUODECIM_MANAGED
!include "${__FILEDIR__}\hooks.nsh"

; Only this NSIS variant owns the managed program directory. SQLite, preferences
; and encrypted credentials are stored outside it by the supervisor.
!macro NSIS_HOOK_PREINSTALL
  IfFileExists "$WINDIR\Sysnative\tar.exe" +4
  IfFileExists "$SYSDIR\tar.exe" +3
  MessageBox MB_ICONSTOP "Esta versión requiere tar.exe de Windows 10 o posterior." /SD IDOK
  Abort
!macroend

!macro NSIS_HOOK_POSTINSTALL
  Push $0
  Push $1
  StrCpy $0 "$WINDIR\Sysnative\tar.exe"
  IfFileExists "$0" +2
  StrCpy $0 "$SYSDIR\tar.exe"
  IfFileExists "$INSTDIR\duodecim-managed.new\.opendots-installed" 0 check_old
  !insertmacro RemoveManagedTree "duodecim-managed.new"
  IfErrors managed_failed
check_old:
  IfFileExists "$INSTDIR\duodecim-managed.old\.opendots-installed" 0 check_staging
  IfFileExists "$INSTDIR\duodecim-managed\.opendots-installed" 0 restore_previous
  !insertmacro RemoveManagedTree "duodecim-managed.old"
  IfErrors managed_failed
  Goto check_staging
restore_previous:
  ClearErrors
  Rename "$INSTDIR\duodecim-managed.old" "$INSTDIR\duodecim-managed"
  IfErrors managed_failed
check_staging:
  IfFileExists "$INSTDIR\duodecim-managed.new\*.*" managed_failed
  IfFileExists "$INSTDIR\duodecim-managed.old\*.*" managed_failed
  IfFileExists "$INSTDIR\duodecim-managed\*.*" 0 managed_prepare
  IfFileExists "$INSTDIR\duodecim-managed\.opendots-installed" 0 managed_failed
managed_prepare:
  ClearErrors
  CreateDirectory "$INSTDIR\duodecim-managed.new"
  IfErrors managed_failed
  FileOpen $1 "$INSTDIR\duodecim-managed.new\.opendots-installed" w
  IfErrors managed_failed
  FileClose $1
  DetailPrint "Instalando OpenDots y Node.js..."
  nsExec::Exec '"$0" -xzf "$INSTDIR\duodecim-managed.tar.gz" -C "$INSTDIR\duodecim-managed.new"'
  Pop $1
  StrCmp $1 "0" 0 managed_cleanup
  IfFileExists "$INSTDIR\duodecim-managed.new\runtime\node.exe" 0 managed_cleanup
  IfFileExists "$INSTDIR\duodecim-managed.new\opendots\dist\server\server\index.js" 0 managed_cleanup
  ClearErrors
  FileOpen $1 "$INSTDIR\duodecim-managed.new\.opendots-installed" w
  IfErrors managed_cleanup
  FileClose $1
  ClearErrors
  IfFileExists "$INSTDIR\duodecim-managed\.opendots-installed" 0 managed_activate
  Rename "$INSTDIR\duodecim-managed" "$INSTDIR\duodecim-managed.old"
  IfErrors managed_cleanup
managed_activate:
  ClearErrors
  Rename "$INSTDIR\duodecim-managed.new" "$INSTDIR\duodecim-managed"
  IfErrors managed_restore
  IfFileExists "$INSTDIR\duodecim-managed.old\.opendots-installed" 0 managed_finish
  ; Preserve locally edited gateway modules from the former installation.
  IfFileExists "$INSTDIR\apps\duodecim-agent-lab\gateway_managed.py" 0 managed_remove_old
  Rename "$INSTDIR\apps\duodecim-agent-lab" "$INSTDIR\apps\duodecim-agent-lab.previous"
managed_remove_old:
  !insertmacro RemoveManagedTree "duodecim-managed.old"
  IfErrors managed_failed
managed_finish:
  Delete "$INSTDIR\duodecim-managed.tar.gz"
  Goto managed_done
managed_restore:
  IfFileExists "$INSTDIR\duodecim-managed.old\.opendots-installed" 0 managed_cleanup
  Rename "$INSTDIR\duodecim-managed.old" "$INSTDIR\duodecim-managed"
managed_cleanup:
  !insertmacro RemoveManagedTree "duodecim-managed.new"
managed_failed:
  MessageBox MB_ICONSTOP "No se pudo instalar el motor incluido. Revisá la carpeta de destino y el espacio disponible." /SD IDOK
  Abort
managed_done:
  Pop $1
  Pop $0
!macroend
