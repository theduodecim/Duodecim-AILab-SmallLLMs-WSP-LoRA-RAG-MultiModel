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
  IfFileExists "$INSTDIR\duodecim-managed\*.*" managed_failed
  CreateDirectory "$INSTDIR\duodecim-managed"
  DetailPrint "Instalando OpenDots y Node.js..."
  nsExec::Exec '"$0" -xzf "$INSTDIR\duodecim-managed.tar.gz" -C "$INSTDIR\duodecim-managed"'
  Pop $1
  StrCmp $1 "0" 0 managed_failed
  IfFileExists "$INSTDIR\duodecim-managed\runtime\node.exe" 0 managed_failed
  IfFileExists "$INSTDIR\duodecim-managed\opendots\dist\server\server\index.js" 0 managed_failed
  ClearErrors
  FileOpen $1 "$INSTDIR\duodecim-managed\.opendots-installed" w
  IfErrors managed_failed
  FileClose $1
  Delete "$INSTDIR\duodecim-managed.tar.gz"
  Goto managed_done
managed_failed:
  MessageBox MB_ICONSTOP "No se pudo instalar el motor incluido. Revisá la carpeta de destino y el espacio disponible." /SD IDOK
  Abort
managed_done:
  Pop $1
  Pop $0
!macroend
