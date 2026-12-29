# Arquitectura de OpenDots Desktop

## Fase 1

Tauri 2 aloja una ventana local de configuración en WebView2. El frontend estático presenta el estado que devuelve Rust. La capacidad setup expone a esa ventana los comandos declarados en el manifiesto. El filtro de navegación solo permite su origen local y la ventana rechaza pop-ups.

- **Selección.** El diálogo nativo de Windows elige la carpeta u ofrece un node.exe manual. Rust mantiene la selección provisional y valida la identidad básica con package.json y la estructura de fuente o distribución.
- **Detección.** El diagnóstico busca Node en la sesión fnm, sus directorios de versiones, sus enlaces multishell y PATH. Comprueba su versión y los archivos de npm asociados. Seleccionar Node manualmente limita la búsqueda a ese ejecutable.
- **Inspección.** Node ejecuta un script fijo y parsea .env mediante util.parseEnv. El script entrega estados de configuración, el puerto y la ruta de SQLite para que Rust compruebe su presencia dentro de la instalación. Las credenciales de los servicios no se devuelven en el reporte. Disponibilidad de scripts, paquetes y servicios se informa por separado.
- **Persistencia.** El estado vive en LocalAppData. Se escribe un archivo temporal en el mismo directorio y se reemplaza settings.json al completar el guardado. WebView2 almacena los datos de la ventana local en webview-setup.

## Fase 2

1. Rust acepta una solicitud de arranque por vez y conserva el archivo launcher.lock abierto en modo exclusivo por directorio de datos. Un segundo ejecutable con el mismo directorio sale sin iniciar otro servidor.
2. El supervisor resuelve Node y npm por ruta absoluta. Usa el puerto efectivo, comprueba TCP IPv4 y ejecuta el script start de producción compatible. Ante una compilación autorizada, ejecuta primero npm run build con las dependencias disponibles. Un marcador dentro de dist evita dar por terminada una compilación interrumpida o fallida.
3. Windows asigna cada árbol de npm a un Job Object durante CreateProcessW. La escucha propia se verifica por PID, pertenencia al Job Object, ejecutable Node y coincidencia byte a byte entre GET / y dist/client/index.html. Un puerto en conflicto aparece como error. La comprobación HTTP está acotada a loopback. [Atributos de proceso en Windows](https://learn.microsoft.com/en-us/windows/win32/api/processthreadsapi/nf-processthreadsapi-updateprocthreadattribute)
4. Para reconocer una instancia externa se exige el Node resuelto, la ruta absoluta del servidor compilado en la línea de comandos y la coincidencia de la interfaz. Una línea relativa, una escucha en todas las interfaces o una identidad incompleta se informa como conflicto. El supervisor conserva los procesos externos sin intervenirlos.
5. El cierre solicita Ctrl+C solo en la consola privada del árbol propio tras comprobar sus integrantes. Si la señal no está disponible o el árbol sigue activo al vencer el plazo, se cierra el Job Object. Al terminar forzosamente el lanzador, Windows cierra su último handle del Job Object y termina los descendientes. [Eventos de consola](https://learn.microsoft.com/en-us/windows/console/generateconsolectrlevent)

Los plazos predeterminados son cinco minutos para compilar, 45 segundos para verificar el arranque y hasta diez segundos para el cierre cooperativo. El servidor iniciado se enlaza a 127.0.0.1. El registro acotado conserva transiciones y datos de diagnóstico seleccionados, sin volcar la salida bruta del proceso.

La configuración original conserva la fuente de valores de OpenDots. Un modelo alternativo añade OPENAI_BASE_URL, OPENAI_API_KEY y OPENAI_MODEL exclusivamente al entorno de npm start. No se guardan las credenciales de sesión. El propio OpenDots carga .env y Node da precedencia a los valores heredados. La disponibilidad del proveedor y la validez del modelo en cada Dot son verificaciones posteriores.

## Fase 3

- **Ventanas y arranque.** Una instalación guardada y reconocida pasa directamente a la ventana local de carga. Cuando el supervisor presenta un endpoint verificado, Rust abre la ventana principal sobre la UI original. La configuración y los controles de diagnóstico quedan en una ventana local separada accesible desde el menú nativo. Si el proceso o su escucha desaparecen, se retira la WebView y vuelve la pantalla de recuperación.
- **Origen y permisos.** La ventana principal acepta únicamente el origen HTTP de loopback con el puerto verificado. La etiqueta opendots queda fuera de las capacidades de Tauri y la API global está deshabilitada. La configuración y el inicio tienen listas de comandos separadas y exclusivas del origen empaquetado. El visor deshabilita mensajes WebView, objetos del host, guardado de contraseñas y autocompletado. [Capacidades de Tauri](https://v2.tauri.app/security/capabilities/)
- **Navegación.** Las rutas del mismo origen se mantienen en el visor. Las aperturas de ventana iniciadas por el usuario pueden derivar al navegador del sistema un destino HTTP(S) sin credenciales en la URL. Una redirección de la ventana principal a otro origen queda bloqueada. [Gestos en WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/reference/win32/icorewebview2newwindowrequestedeventargs)
- **Datos de navegador.** El visor usa un directorio WebView2 derivado de la ruta canónica de la instalación. Mantener el perfil y el origen preserva el almacenamiento persistente. OpenDots guarda el token de propietario en sessionStorage y sigue aplicando su autorización en el servidor. [Datos de usuario de WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/user-data-folder)

La creación dinámica se ejecuta desde un hilo de trabajo para evitar la creación reentrante de WebView2 en eventos de Windows. La implementación usa las versiones de SHA-2 y WebView2 COM que ya estaban en el lockfile de Tauri. [Creación de ventanas WebView en Tauri](https://docs.rs/tauri/2.13.1/tauri/webview/struct.WebviewWindowBuilder.html#method.new)

## Fase 3.1

Los perfiles nuevos del visor se guardan en `wv/<id>`, relativo al directorio de datos de la aplicación. El identificador son los primeros 24 dígitos hexadecimales del SHA-256 de la ruta canónica de la instalación. Se conserva un perfil anterior cuando ya contiene el subdirectorio `EBWebView`. WebView2 añade sus propios subdirectorios al perfil. El cambio redujo la ruta de 247 a 193 unidades UTF-16 y permitió la transición al visor en el mismo entorno aislado que había devuelto `0x80080005`.

`desktop.log` registra la verificación del endpoint, la longitud de la ruta del perfil, la creación y configuración de la ventana, los errores de WebView2 y el fin de navegación al origen local. El archivo se limita a 128 KiB. [Validación gráfica y consumo](../../docs/progress/2026-12-28-opendots-desktop-phase31.md).

## Fase 4

- **Persistencia.** `models.rs` guarda los perfiles versionados, la última selección aplicada y una configuración anterior en `model-profiles.json`. Reutiliza la escritura atómica de la configuración. Las claves se protegen con DPAPI de usuario. Las vistas IPC devuelven metadatos y estados de aplicación. El formulario permite conservar la clave para su URL guardada y solicita una clave al cambiar el destino.
- **Comprobación.** Rust valida el destino y ejecuta un script fijo con el Node local en un proceso transitorio. La solicitud de prueba y la clave viajan por entrada estándar. El script usa un plazo total, un máximo de respuesta, redirecciones desactivadas y estados sanitizados. El catálogo GET y la finalización POST son acciones separadas. La salida de inferencia confirma la recepción de una respuesta sin mostrar su cuerpo.
- **Aplicación.** El supervisor etiqueta un arranque propio con la revisión entregada al entorno del proceso. El panel confirma el perfil cuando el puerto, el proceso y la interfaz se verifican. Un cambio desde un proceso propio requiere confirmación, espera el cierre y verifica el siguiente arranque antes de persistir la elección. Si falla, intenta iniciar la última configuración aplicada. Las instancias externas conservan su ciclo de vida.
- **Aislamiento.** La ventana setup es la única capacidad con comandos de perfiles. OpenDots conserva su visor, perfil de navegador y autenticación. El único contrato de configuración de modelo con OpenDots son `OPENAI_BASE_URL`, `OPENAI_API_KEY` y `OPENAI_MODEL` en el entorno del proceso hijo. El cliente de chat y sus redirecciones pertenecen a la instalación externa. [Informe de Fase 4](../../docs/progress/2026-12-28-opendots-desktop-phase4.md).

## Fase 5 · integración verificada fuera de la ventana principal

El gateway restringido de Agent Lab recibió solicitudes autenticadas del `DotAgent` original en un ensayo aislado. Laya seleccionó una herramienta de lectura, Hybrid generó los argumentos, OpenDots ejecutó la lectura y el modelo usó el resultado. La interfaz original conserva su dependencia de Intelligence para gestionar hilos.

El gateway `8092` y el único proceso de Hybrid `8093` usan credenciales efímeras distintas en loopback. Hybrid sirve chat y embeddings con el mismo GGUF. El gateway abre su puerto tras verificar el rechazo de solicitudes de inferencia anónimas, el catálogo esperado y una respuesta de embeddings autenticada. El controlador de prueba Windows verificó la identidad y el cierre de los procesos propios. El supervisor de Desktop aplica estos controles dentro de sus Job Objects. [Informe de Fase 5](../../docs/progress/2026-12-28-opendots-desktop-phase5.md) · [Validación de seguridad](../../docs/progress/2026-12-28-opendots-desktop-phase5-followup.md).

El modo local experimental usa el runtime SSE instalado y guarda mensajes y turnos en un SQLite propio de la instalación. Cada turno conserva el mensaje de entrada y persiste mensajes y eventos en una transacción al terminar. Si el proceso cae, el nuevo proceso marca el turno interrumpido y conserva su entrada. La reconexión a un turno activo recibe sus eventos y el historial confirmado se recupera a partir de los mensajes persistidos. El supervisor distingue la elección del almacenamiento de la del proveedor, y puede iniciar el gateway y una sola instancia autenticada de Hybrid mediante Job Objects propios. [Piloto de Fase 5](../../docs/progress/2026-12-28-opendots-desktop-phase5-local-threads.md).

## Fase 6 · experiencia de Windows

La bandeja nativa y las ventanas se administran desde Rust. Ocultar conserva la misma WebView2 y su estado. El indicador de bandeja y el panel muestran el estado saneado del supervisor. Si Windows no admite la bandeja, Desktop mantiene la ventana accesible y el cierre normal del lanzador.

El panel guarda preferencias en `desktop-preferences.json` bajo AppData. El inicio con Windows es una opción independiente, registrada para la cuenta actual con el argumento `--background` y sin información de autenticación. Las capacidades nuevas quedan restringidas al panel de configuración incluido.

Después de perder una escucha propia verificada, el supervisor libera los Jobs de esa sesión y aplica un reintento con espera. El cierre explícito y la cancelación inhiben reintentos. El bloqueo de instalación, el origen del visor y la verificación de procesos y credenciales conservan los controles de Fase 5. [Validación de Fase 6](../../docs/progress/2026-12-29-opendots-desktop-phase6.md).

## Fases siguientes

| Fase | Entrega |
|---|---|
| 5 | Perfil Hybrid + Laya, arranque autorizado e integración con el gateway existente. Validar seguridad, ciclo de herramientas y fallos. |
| 6 | Bandeja, activación de la ventana existente al lanzar otra copia, inicio opcional con Windows, notificaciones y preferencias de cierre. |
| 7 | Pruebas complementarias, compilación x64, instalador y evidencia de aceptación. |

## Fase 7 · instalación Preview

Tauri 2 genera un NSIS por usuario, con acceso desde Inicio y opción de acceso directo en el escritorio. El instalador detecta WebView2 y usa el bootstrapper oficial si falta. La carpeta de programa predeterminada es `%LOCALAPPDATA%\OpenDots Desktop Preview`. El estado de la aplicación sigue en `%LOCALAPPDATA%\OpenDots Desktop` y se conserva al desinstalar. Si el inicio automático apunta al ejecutable que se desinstala, el instalador retira esa entrada de Windows.

Los recursos empaquetados incluyen el parche de SQLite y los módulos reutilizados del gateway. El supervisor localiza esa copia junto al ejecutable o usa el árbol de código elegido explícitamente. La instalación externa de OpenDots, los entornos Python y los artefactos del modelo siguen siendo requisitos locales. El inicio de Hybrid conserva un solo servidor para chat y embeddings. La instalación mantiene el asistente, los perfiles DPAPI y los controles de la bandeja.
