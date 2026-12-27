# OpenDots Desktop 0.1.0 · Fase 1

Asistente de escritorio para seleccionar y comprobar una instalación externa de OpenDots en Windows x64. Guarda la selección entre ejecuciones y muestra la configuración original como perfil de partida. La ventana de OpenDots y el arranque administrado se incorporan en fases posteriores.

## Uso

1. Abrí el ejecutable y elegí la carpeta que contiene el proyecto OpenDots.
2. Revisá la estructura, los scripts npm, las dependencias detectadas, Node, el puerto, SQLite y los servicios declarados. Podés seleccionar manualmente un node.exe compatible si la detección automática no lo encuentra.
3. Guardá la instalación. Al reabrir el ejecutable podés volver a comprobarla o elegir otra carpeta.

El asistente guarda la ruta y el Node manual, si lo elegiste, en %LOCALAPPDATA%\OpenDots Desktop\settings.json. Procesa .env como datos para mostrar estados. Comprueba la presencia de SQLite sin abrir la base. Se puede guardar una instalación reconocida con requisitos pendientes para resolverlos más adelante.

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

[Arquitectura y fases siguientes](ARCHITECTURE.md)
