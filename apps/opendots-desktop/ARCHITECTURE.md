# Arquitectura de OpenDots Desktop

## Fase 1

Tauri 2 aloja una ventana local de configuración en WebView2. El frontend estático presenta el estado que devuelve Rust. La capacidad setup expone los cinco comandos declarados en el manifiesto a esa ventana. El filtro de navegación solo permite su origen local y la ventana rechaza pop-ups. Se usa la API global de Tauri para el frontend empaquetado, que es la única página de esta fase. La ventana de OpenDots deberá tener su propia política y quedar fuera de esa capacidad.

- **Selección.** El diálogo nativo de Windows elige la carpeta u ofrece un node.exe manual. Rust mantiene la selección provisional y valida la identidad básica con package.json y la estructura de fuente o distribución.
- **Detección.** El diagnóstico busca Node en la sesión fnm, sus directorios de versiones, sus enlaces multishell y PATH. Comprueba su versión y los archivos de npm asociados. Seleccionar Node manualmente limita la búsqueda a ese ejecutable.
- **Inspección.** Node ejecuta un script fijo y parsea .env mediante util.parseEnv. El script entrega estados de configuración, el puerto y la ruta de SQLite para que Rust compruebe su presencia dentro de la instalación. Las credenciales de los servicios no se devuelven en el reporte. Disponibilidad de scripts, paquetes y servicios se informa por separado.
- **Persistencia.** El estado vive en LocalAppData. Se escribe un archivo temporal en el mismo directorio y se reemplaza settings.json al completar el guardado. WebView2 almacena los datos de la ventana local en webview-setup.

## Fases siguientes

| Fase | Entrega |
|---|---|
| 2 | Supervisor de procesos propios y detección segura de instancias externas. Ejecutar scripts npm existentes con Node y npm resueltos, origen loopback, registro de estados, control de conflictos y cierre del árbol. |
| 3 | Interfaz original de OpenDots como contenido principal de su WebView2. Validar navegación, sesión, streaming y WebSockets. |
| 4 | Perfiles y pruebas de proveedor, DPAPI y conmutación con vuelta al perfil anterior. Inyectar OPENAI_BASE_URL, OPENAI_API_KEY y OPENAI_MODEL en el entorno del hijo, conservando el arranque original como opción. |
| 5 | Perfil Hybrid + Laya, arranque autorizado e integración con el gateway existente. Validar seguridad, ciclo de herramientas y fallos. |
| 6 | Bandeja, instancia única, inicio opcional con Windows, notificaciones y control de cierre. |
| 7 | Pruebas complementarias, compilación x64, instalador y evidencia de aceptación. |

La prueba de precedencia de Fase 1 usa el mismo flag de Node que OpenDots, un .env sintético y valores heredados por el proceso. Cubre la configuración original, la sobreescritura y la vuelta a la original. El lanzador incorporará ese contrato cuando exista el punto de arranque administrado.
