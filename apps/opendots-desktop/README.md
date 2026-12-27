# OpenDots Desktop 0.1.0 · Fase 2

Lanzador de escritorio para seleccionar, comprobar y supervisar una instalación externa de OpenDots en Windows x64. La ventana actual muestra el diagnóstico y los controles del servidor. La integración de la interfaz de OpenDots corresponde a la Fase 3.

## Uso

1. Abrí el ejecutable y elegí la carpeta que contiene el proyecto OpenDots.
2. Revisá la estructura, los scripts npm, las dependencias detectadas, Node, el puerto, SQLite y los servicios declarados. Podés seleccionar manualmente un node.exe compatible si la detección automática no lo encuentra.
3. Guardá la instalación. Al reabrir el ejecutable podés volver a comprobarla o elegir otra carpeta.
4. Elegí **Iniciar servidor**. Si faltan los artefactos de producción, marcá **Compilar si faltan los artefactos** para habilitar npm run build. El supervisor usa npm start y comprueba que el servidor aparezca en 127.0.0.1.
5. Usá **Detener** para cerrar el servidor propio. Cerrar el lanzador también solicita su cierre. Si se detecta una instancia externa verificada, el panel informa su estado.

**Modelo para este arranque** permite ingresar Base URL, API key y Model ID. Son temporales y se aplican al proceso hijo. Con la opción desactivada se usa la configuración original. Si el endpoint local admite una clave simbólica, podés usar la que requiera el proveedor.

El asistente guarda la ruta y el Node manual, si lo elegiste, en %LOCALAPPDATA%\OpenDots Desktop\settings.json. El diagnóstico lee .env como datos y comprueba la presencia de SQLite. El servidor iniciado por OpenDots usa su base habitual y puede ejecutar tareas pendientes. Para ensayar el arranque, seleccioná una copia de código con dependencias ya disponibles, una .env sintética y una base nueva.

El registro de esta sesión aparece en el panel. El historial local está en %LOCALAPPDATA%\OpenDots Desktop\supervisor.log. Solo registra transiciones, resultados de comprobación y categorías conocidas de error.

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

[Arquitectura y fases siguientes](ARCHITECTURE.md)
