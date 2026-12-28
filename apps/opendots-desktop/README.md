# OpenDots Desktop 0.1.0 · Fase 3.1

Aplicación Windows x64 que abre la interfaz original de una instalación externa de OpenDots en WebView2 y supervisa su servidor local.

## Uso

1. Abrí el ejecutable. La primera vez, elegí la carpeta de OpenDots, revisá el diagnóstico y pulsá **Guardar y abrir**.
2. Las aperturas siguientes recuperan esa instalación, detectan o inician el servidor y muestran directamente su interfaz. Si falta la compilación de producción, **Compilar e iniciar** autoriza npm run build. Si falla el arranque, la ventana de inicio muestra el motivo y permite reintentar.
3. El menú **OpenDots → Configuración** abre una ventana independiente con el diagnóstico y el registro. Para cambiar de instalación, detené primero el servidor propio desde esa ventana.
4. Cerrar la ventana principal solicita el cierre del servidor propio. Una instancia externa verificada queda en ejecución.

**Modelo para este arranque** permite ingresar Base URL, API key y Model ID. Son temporales y se aplican al proceso hijo. Con la opción desactivada se usa la configuración original. Si el endpoint local admite una clave simbólica, podés usar la que requiera el proveedor.

El asistente guarda la ruta y el Node manual, si lo elegiste, en %LOCALAPPDATA%\OpenDots Desktop\settings.json. El diagnóstico lee .env como datos y comprueba la presencia de SQLite. El servidor iniciado por OpenDots usa su base habitual y puede ejecutar tareas pendientes. Para ensayar el arranque, seleccioná una copia de código con dependencias ya disponibles, una .env sintética y una base nueva.

Cada instalación tiene un perfil persistente de WebView2. El tema y el almacenamiento persistente se conservan para el mismo origen. Si OpenDots requiere un token de propietario, conserva la sesión al navegar dentro del visor y vuelve a pedir el token al cerrar y reabrir el ejecutable. El código original guarda el token en sessionStorage. El perfil pertenece a OpenDots Desktop y es independiente del navegador habitual.

El registro de esta sesión aparece en el panel. El historial local del supervisor está en `%LOCALAPPDATA%\OpenDots Desktop\supervisor.log`. `desktop.log`, en la misma carpeta, registra la creación del visor, la longitud de la ruta del perfil y el fin de la navegación local.

## Compilar y probar

Requisitos de compilación en Windows x64: Tauri CLI 2.13.1, Rust para el destino Windows y el toolchain de ese destino. La ventana usa WebView2 Evergreen. Para comprobar y arrancar esta versión de OpenDots se necesita Node 24 o posterior, según engines.node del proyecto seleccionado.

Desde esta carpeta, usá una CLI existente y un caché de Cargo con las dependencias del lockfile. Si reutilizás el kit GNU de Studio, indicá también el directorio que contiene gcc y dlltool.

~~~powershell
$env:OPENDOTS_TAURI_CLI = '<ruta a @tauri-apps/cli/tauri.js>'
$env:OPENDOTS_BUILD_KIT = '<directorio del kit Rust de Studio>'
$env:OPENDOTS_GNU_BIN = '<directorio bin de MinGW GNU>'
$env:CARGO_NET_OFFLINE = 'true'
npm test
npm run build -- --target x86_64-pc-windows-gnu
~~~

OPENDOTS_BUILD_KIT y OPENDOTS_GNU_BIN son opcionales si el toolchain ya está en PATH. CARGO_HOME y CARGO_TARGET_DIR admiten directorios propios para aislar el caché y los artefactos. La salida predeterminada del comando de compilación va a src-tauri/target/x86_64-pc-windows-gnu/release/opendots-desktop.exe.

npm test usa Node 24 con un npm asociado. Para comprobar el código real de OpenDots en producción, la bitácora documenta el ensayo separado con OPENDOTS_ISOLATED_ROOT.

[Arquitectura y fases siguientes](ARCHITECTURE.md) · [Evidencia de Fase 3](../../docs/progress/2026-12-27-opendots-desktop-phase3.md) · [Validación gráfica y consumo](../../docs/progress/2026-12-28-opendots-desktop-phase31.md)
