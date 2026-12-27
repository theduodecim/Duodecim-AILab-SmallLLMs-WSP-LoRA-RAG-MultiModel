# OpenDots Desktop · Fase 1 · 27 de diciembre de 2026

Rama feat/opendots-desktop desde main en ca2c002. La fase entrega el asistente Windows de selección, inspección y persistencia. La instalación permanece externa. [Uso](../../apps/opendots-desktop/README.md) · [Arquitectura](../../apps/opendots-desktop/ARCHITECTURE.md)

## Entorno y precedencia

Se localizó Node 24.24.0 y npm 11.21.3 siguiendo un enlace multishell que apuntaba a una raíz fnm fuera de AppData. La detección del asistente cubre ese caso sin inicializar un perfil PowerShell. Se reutilizó el kit de Studio con un caché Cargo separado y acceso offline.

En la revisión de OpenDots 2f2884d, se ejecutó exclusivamente el flag de Node que carga .env y se compararon las tres variables con valores de prueba suministrados al proceso. Las tres comparaciones pasaron con Node 24.24.0. El archivo real conservó su SHA-256. La repetición con datos sintéticos cubre configuración original, sobreescritura, recuperación de la original y lectura sanitizada. La prueba no necesitó arrancar OpenDots ni abrir su base de datos.

## Pruebas de Windows

- npm test pasó cinco pruebas Rust y dos de Node. Se verificaron detección de estructura, orden de versiones fnm, creación y reemplazo de la configuración, lectura de JSON inválido, precedencia y reporte de .env sin claves.
- La compilación offline con Tauri 2.13.1 generó el ejecutable 0.1.0 para Windows x64.
- El ejecutable abrió WebView2, mostró el selector nativo y diagnosticó la instalación externa con espacios en la ruta. Mostró Node 24.24.0 desde fnm, npm 11.21.3, el puerto 4310 y la presencia del archivo SQLite. El guardado se verificó en un LocalAppData aislado que contenía una copia de prueba del enlace fnm.
- La automatización de la ventana se detuvo con Escape antes de la reapertura gráfica. La lectura de una configuración guardada y su reemplazo se comprobaron en las pruebas automatizadas.

## Alcance pendiente

La Fase 2 incorpora arranque, verificación de la instancia que escucha en el puerto y supervisión de procesos. La inyección de perfiles como parte de un arranque real queda por comprobar en esa ruta. La Fase 3 incorpora la ventana de la interfaz original. Las fases posteriores del plan conservan sus criterios de prueba.
