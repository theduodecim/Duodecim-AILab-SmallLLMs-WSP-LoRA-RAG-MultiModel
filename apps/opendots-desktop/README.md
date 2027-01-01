# OpenDots Desktop Preview para Windows x64

La Preview 0.3.1 de Actions incorpora OpenDots con el parche de Duodecim, Node 24 y las dependencias de producción. El supervisor de Tauri 2 abre la interfaz original en WebView2. También admite una instalación externa.

La Preview 0.2.4 normaliza los mensajes de herramientas y, ante un rechazo HTTP 400 o 422 al devolver resultados, pide al modelo que termine sin ofrecer más herramientas. Los errores del chat local indican la etapa y el estado HTTP disponible.

En 0.2.6 el chat local omite los eventos de razonamiento intermedio del proveedor que interrumpían las llamadas web y MCP. Acepta plazos con «plz» o «por favor» y una corrección como «en un minuto» después de una respuesta de texto.

El desinstalador 0.2.6 utiliza un auxiliar nativo para quitar el motor marcado. Si hay archivos bloqueados, cerrá OpenDots desde la bandeja y reintentá. Esta mejora se aplica al desinstalador que instala 0.2.6. Una versión anterior puede usar su desinstalador previo al actualizar.

## Investigación por objetivo

En un Dot con investigación autorizada, indicá el objetivo y el perfil buscado en **Role instructions**. El modelo decide qué fuentes públicas consultar y cómo reformular la búsqueda según la evidencia. La búsqueda informa cuántos dominios y enlaces sin observar encontró. Compara con los resultados de herramientas de los últimos 100 mensajes del mismo chat e ignora fragmentos y parámetros comunes de seguimiento. Dos enlaces diferentes pueden describir el mismo pedido. La vigencia debe verificarse en la fuente. Para continuar cada día usá el reloj del mismo chat.

## Resumen de captación

En un chat local sin página ni enlace adjunto, escribí `/embudo`, hacé un salto de línea con Mayús + Enter y pegá desde Excel las columnas A a H de `Indicadores_Embudo`, con encabezados y sin filas de totales. Usá una fila por fecha (AAAA-MM-DD o DD/MM/AAAA), hasta 4000 caracteres por pedido. El cálculo local diferencia ceros, faltantes y conteos parciales. Excluye avisos condicionados del total elegible y rechaza fechas duplicadas. El pedido y su respuesta se guardan en el historial SQLite. El comando no abre archivos XLSX ni consulta redes sociales.

## Tareas locales con el reloj

Desde un chat, pulsá el reloj y elegí **Once in one minute** para una sola ejecución o **Every minute (testing)** para repetir después de cada éxito. El primer turno espera el intervalo seleccionado. El motor ejecuta el pedido con el modelo configurado en ese momento y guarda la respuesta en el mismo chat. El texto del pedido no modifica el intervalo del reloj.

Mantené el motor activo, incluso si ocultás la ventana. Si está apagado, las tareas pendientes esperan al próximo inicio. En **Scheduled & activity** podés pausar, cancelar o reintentar una tarea. La investigación debe estar habilitada. Un chat ocupado o una ejecución interrumpida pueden requerir reintento manual.

## Respuestas diferidas en el chat local

Probá «me mandás 1 + 1 en un minuto?» o «recordame en 10 minutos tomar agua». El motor prepara la respuesta con el modelo al recibir el pedido, sin herramientas, y guarda el resultado en SQLite. El chat abierto lo recupera al vencer el plazo. Si está cerrado, lo muestra cuando volvés a entrar. Admite pedidos únicos con segundos, minutos u horas hasta 24 horas, sin notificación externa, recurrencia ni tareas en segundo plano.

## Empezar con el motor incluido

1. Cerrá la aplicación anterior desde la bandeja con **Salir de OpenDots Desktop**. Ejecutá el instalador por usuario y abrí **OpenDots Desktop Preview** desde Inicio.
2. En **Instalación → OpenDots incluido**, creá y guardá una clave de propietario de 24 a 256 caracteres ASCII visibles, sin espacios. Pulsá **Guardar y abrir OpenDots incluido**. Ingresá esa misma clave cuando OpenDots pida el token de propietario. La clave del servidor queda protegida con DPAPI de tu cuenta de Windows.
3. En **Configuración → Modelos y conexiones**, configurá y aplicá un perfil compatible con OpenAI para usar el chat. El motor incluido utiliza SQLite local y escucha en `127.0.0.1:4310`. Para usar Hybrid + Laya como proveedor externo elegí su endpoint compatible. La Preview 0.2.4 excluye los módulos Python del gateway. Si utilizabas el arranque administrado, configurá el árbol externo del gateway antes de actualizar o desactivá ese arranque.
4. Las aperturas siguientes recuperan la selección guardada. Si ya tenías una instalación externa, conservás esa selección. Para cambiar al motor incluido, detené el servidor propio desde Configuración. Cada instalación externa mantiene su historial separado. El cambio no migra conversaciones.

El chat local permite revisar borradores nuevos y aprobar acciones MCP. Activá cada herramienta en el Dot. Revisá los argumentos de la tarjeta antes de aprobar. En SQLite las operaciones sin marca de lectura requieren aprobación incluso si la conexión no la pide. El reloj y la voz conservan acceso de lectura MCP y a páginas autorizadas. Usá servidores de confianza, ya que un servidor puede declarar incorrectamente una operación como lectura.

## Computadora de cada Dot

[Activar OpenBot local con Docker y WSL2](OPENBOT.md) o conservar el servicio externo. El modelo de inferencia puede seguir siendo remoto.

## Integraciones opcionales

El motor incluido toma las siguientes variables del entorno del proceso Desktop. Cerrá la aplicación desde la bandeja antes de relanzarla. Anteponé `OPENDOTS_DESKTOP_` a **cada nombre** de la tabla. Por ejemplo, para voz se usan `OPENDOTS_DESKTOP_VOICE_API_KEY` y `OPENDOTS_DESKTOP_VOICE_MODEL`. Las variables de entorno pueden ser visibles para procesos de tu usuario. Usá valores temporales y nunca incluyas secretos en el repositorio.

| Función | Variables sin prefijo | Requisitos |
| --- | --- | --- |
| Voz | `VOICE_API_KEY`, `VOICE_MODEL`, opcional `VOICE_NAME` | OpenAI Realtime, micrófono y modelo de texto. Se envía audio al proveedor. |
| Navegación interactiva, archivos y terminal | `COMPUTER_SUPERVISOR_URL`, `COMPUTER_SUPERVISOR_TOKEN`, `COMPUTER_TOKEN`, opcional `COMPUTER_NAMESPACE` | [OpenBot aislado](https://github.com/CopilotKit/OpenDots/blob/2f2884d/docs/COMPUTERS.md) externo con dos secretos distintos. Iniciá la computadora y autorizá solo los permisos necesarios. |
| Apps | `COMPOSIO_API_KEY` | Habilitá apps en configuración y en el Dot. Revisá los permisos de cada cuenta. Composio puede ejecutar acciones reales sin tarjeta MCP. |
| Lectura web | `WEB_SEARCH_PROVIDER` | `parallel` por defecto con `PARALLEL_API_KEY` opcional, o `browser` con `BROWSER_URL` y `BROWSER_SECRET` para leer URLs públicas. |
| Crear y editar directamente | `PAGE_WRITER_DOTS` | IDs de Dots separados por coma. En chat local y reloj de SQLite, en Spaces autorizados. Permite cambios sin revisión. Dejá vacío para requerir revisión de borradores. |
| Aprendizaje automático | `MODE` con valor `intelligence` e `INTELLIGENCE_API_KEY` | Proyecto CopilotKit Intelligence, contenedor de aprendizaje y entrega de habilidades habilitada en el Dot. |
| Slack | `SLACK_CHANNEL_NAME`, `SLACK_TEAM_ID`, `SLACK_USER_IDS`, opcional `SLACK_DOT_ID` | Modo Intelligence y canal configurado en el servicio. Limitá los usuarios por ID, separados por coma. |

SQLite sigue siendo el modo predeterminado. **Intelligence envía conversaciones al servicio externo** y usa un espacio separado en `threads/bundled/intelligence.sqlite`. Al quitar `OPENDOTS_DESKTOP_MODE` y reiniciar volvés a tu historial local. No se migran conversaciones. El instalador no provisiona cuentas, servicios ni credenciales.

El instalador usa `tar.exe` de Windows 10/11 y WebView2 Evergreen. Si falta WebView2 requiere conexión para el instalador de Microsoft. La Preview está sin firmar. La carpeta `duodecim-managed` dentro del programa contiene únicamente archivos reemplazables. Nunca guardes datos o claves allí. El historial del motor incluido se guarda en `%LOCALAPPDATA%\OpenDots Desktop\threads\bundled\pilot.sqlite`, fuera del programa.

[Origen, compilación y pruebas del paquete](../../docs/progress/2026-12-31-opendots-managed.md)

## Usar una instalación externa de OpenDots

1. Cerrá cualquier instancia anterior de Desktop con **Salir de OpenDots Desktop**. Ejecutá el instalador NSIS y abrí **OpenDots Desktop Preview** desde el menú Inicio. En la última pantalla podés elegir el acceso directo de escritorio.
2. Seleccioná una carpeta de OpenDots compatible. El diagnóstico comprueba Node 24 con npm, la instalación y la compilación de producción. Podés seleccionar el `node.exe` de fnm si la detección automática no lo encuentra. **Guardar y abrir** inicia una compilación existente. Si falta, autorizá **Compilar e iniciar** una vez que estén disponibles las dependencias de esa instalación.
3. En **OpenDots → Configuración → Modelos y conexiones** elegí la configuración original, un perfil de inferencia OpenAI-compatible o Hybrid + Laya administrados. Para Hybrid elegí la carpeta con los modelos y runtimes locales ya preparados. Indicá la raíz externa del proyecto que contiene el gateway. Reiniciá OpenDots para aplicar las opciones de arranque.
4. Para usar SQLite local, seguí los pasos del piloto más abajo con una copia separada. Para cambiar las preferencias de bandeja, abrí **Configuración → Escritorio**.

Requiere Windows x64, WebView2 Evergreen y una instalación de OpenDots con Node 24 y npm. Con WebView2 ausente, NSIS solicita el instalador oficial de Microsoft y requiere conexión a Internet para ese paso. Para Hybrid + Laya hacen falta además los runtimes, los entornos Python y los pesos locales preparados en el laboratorio. El instalador 0.1.0 incluye el código del gateway y el parche de SQLite. Los modelos y runtimes se seleccionan aparte.

La instalación es por usuario y guarda sus archivos en `%LOCALAPPDATA%\OpenDots Desktop Preview` por defecto. La configuración, los perfiles protegidos, el historial SQLite local y los registros viven en `%LOCALAPPDATA%\OpenDots Desktop`. Desinstalar conserva esa carpeta y la instalación de OpenDots seleccionada. Para terminar los servicios antes de desinstalar, usá **Salir de OpenDots Desktop** en la bandeja.

El instalador Preview carece de firma Authenticode. El inicio con Windows se activa explícitamente. Para reabrir una sesión protegida, OpenDots pide el token de propietario nuevamente.

## Uso con una instalación externa
1. Abrí el ejecutable. La primera vez, elegí la carpeta de OpenDots, revisá el diagnóstico y pulsá **Guardar y abrir**.
2. Las aperturas siguientes recuperan esa instalación, detectan o inician el servidor y muestran directamente su interfaz. Si falta la compilación de producción, **Compilar e iniciar** autoriza npm run build. Si falla el arranque, la ventana de inicio muestra el motivo y permite reintentar.
3. El menú **OpenDots → Configuración** abre una ventana independiente con el diagnóstico y el registro. Para cambiar de instalación, detené primero el servidor propio desde esa ventana.
4. Cerrar la ventana principal solicita el cierre del servidor propio. Una instancia externa verificada queda en ejecución.

## Modelos y conexiones

1. Abrí **OpenDots → Configuración → Modelos y conexiones**. Creá un perfil con un nombre, una Base URL compatible con OpenAI, una API key y un Model ID. Las plantillas incluyen NVIDIA NIM, llama.cpp y los gateways Duodecim. Podés usar otros endpoints compatibles.
2. **Consultar modelos** comprueba el endpoint de catálogo y muestra los IDs disponibles. Cuando el catálogo falta o está vacío, ingresá el ID manualmente. **Probar inferencia** envía una solicitud de chat pequeña con un prompt fijo. En remoto esa prueba puede consumir cuota.
3. Guardá el perfil y pulsá **Aplicar perfil**. Si OpenDots ya está abierto, confirmá el reinicio de su instancia propia. El panel distingue la configuración de próximo arranque del perfil confirmado en el proceso.
4. **Recuperar configuración original** vuelve al arranque habitual. **Volver al perfil anterior** recupera la configuración aplicada anteriormente. Si falla un cambio desde un servidor propio, se intenta arrancar con el perfil que funcionaba antes.

La Base URL admite HTTPS y HTTP de loopback. Una clave simbólica como `local` sirve cuando el proveedor la acepta. Si editás un perfil y dejás vacía la clave, se conserva la guardada para la misma URL. Si cambiás la URL, ingresá la clave. La aplicación guarda los perfiles en `%LOCALAPPDATA%\OpenDots Desktop\model-profiles.json` con las claves protegidas por DPAPI del usuario de Windows.

Los Dots con modelo propio pueden prevalecer sobre el modelo global. Un resultado de inferencia valida esa solicitud concreta. La prueba del panel rechaza redirecciones. Para chat con OpenDots usá la URL directa y confiable del proveedor. [Evidencia y límites de redirecciones](../../docs/progress/2026-12-28-opendots-desktop-phase4.md).

El asistente guarda la ruta y el Node manual, si lo elegiste, en %LOCALAPPDATA%\OpenDots Desktop\settings.json. El diagnóstico lee .env como datos y comprueba la presencia de SQLite. El servidor iniciado por OpenDots usa su base habitual y puede ejecutar tareas pendientes. Para ensayar el arranque, seleccioná una copia de código con dependencias ya disponibles, una .env sintética y una base nueva.

Cada instalación tiene un perfil persistente de WebView2. El tema y el almacenamiento persistente se conservan para el mismo origen. Si OpenDots requiere un token de propietario, conserva la sesión al navegar dentro del visor y vuelve a pedir el token al cerrar y reabrir el ejecutable. El código original guarda el token en sessionStorage. El perfil pertenece a OpenDots Desktop y es independiente del navegador habitual.

El registro de esta sesión aparece en el panel. El historial local del supervisor está en `%LOCALAPPDATA%\OpenDots Desktop\supervisor.log`. `desktop.log`, en la misma carpeta, registra la creación del visor, la longitud de la ruta del perfil y el fin de la navegación local.

El ensayo local de Hybrid + Laya verificó inferencia, herramientas de lectura y embeddings del mismo Hybrid. El enlace del gateway con Hybrid requiere autenticación. En **Modelos y conexiones**, elegí el almacenamiento de conversaciones y, opcionalmente, el arranque administrado de Hybrid + Laya Open. Las preferencias se guardan para el próximo arranque de OpenDots. Cada opción de almacenamiento puede utilizar el proveedor original o un perfil OpenAI-compatible. El gateway administrado tiene prioridad cuando se activa.

### Piloto de conversaciones locales

El modo local requiere una copia aislada de OpenDots `2f2884d`, las dependencias ya instaladas y Node 24. Aplicá el parche sólo en la copia y elegí esa carpeta desde Desktop después de compilar. El instalador deja una copia del parche en el subdirectorio `patches` de la carpeta del programa. [Parche reproducible](patches/opendots-2f2884d-local-threads.patch).

```powershell
git apply --check $patch
git apply $patch
npm run build
```

`$patch` debe contener la ruta absoluta al parche. Para revertirlo en la copia, usá `git apply --reverse $patch` y volvé a compilar. Seleccioná **SQLite local · experimental** y proporcioná un `OWNER_TOKEN` de al menos 24 caracteres en el entorno del proceso. Desktop asigna un archivo SQLite en su directorio de datos propio para cada instalación. Para un arranque directo, definí en el entorno `OPENDOTS_CONVERSATIONS=local` y una ruta absoluta nueva en `OPENDOTS_LOCAL_DATABASE_PATH`. Los tres parámetros de inferencia se conservan.

El arranque administrado necesita la carpeta del laboratorio que contiene los artefactos existentes. La versión 0.2.4 requiere un gateway externo. El árbol de código del gateway sigue disponible como opción explícita para desarrollo. Verifica el puerto antes de iniciar servicios e introduce credenciales efímeras en los entornos de los procesos. Voz, Slack, habilidades remotas y tareas programadas quedan fuera del piloto. [Resultados y limitaciones de Fase 5](../../docs/progress/2026-12-28-opendots-desktop-phase5-local-threads.md).

## Bandeja y preferencias de Windows

En **Configuración → Escritorio** podés elegir si el botón de minimizar oculta la ventana en la bandeja, si al cerrar la ventana se mantienen los servicios activos y si Windows recibe avisos. De forma predeterminada, el botón de minimizar usa la barra de tareas y cerrar la ventana detiene los servicios propios. Desktop queda disponible en la bandeja. Cuando los servicios se mantienen activos, la restauración vuelve a la misma ventana de chat.

El ícono de la bandeja permite abrir OpenDots, acceder a la configuración y los registros, reintentar servicios y salir. **Salir de OpenDots Desktop** termina el lanzador y su árbol de procesos. Si se interrumpe una sesión propia que ya estaba disponible, el supervisor realiza un intento automático. Los errores posteriores quedan visibles para reintentar desde la bandeja o la pantalla de estado.

El inicio con Windows está desactivado por defecto. Activarlo registra el ejecutable actual para la cuenta de Windows y abre Desktop en la bandeja después de iniciar sesión. Si movés el ejecutable, podés actualizar la entrada desde la nueva ubicación. [Validación y mediciones de Fase 6](../../docs/progress/2026-12-29-opendots-desktop-phase6.md).

## Compilar y probar

Requisitos de compilación en Windows x64: Tauri CLI 2.13.1, Rust para el destino Windows y el toolchain de ese destino. La ventana usa WebView2 Evergreen. Para comprobar y arrancar esta versión de OpenDots se necesita Node 24 o posterior, según engines.node del proyecto seleccionado.

El siguiente procedimiento genera la Preview liviana 0.1.0 para una instalación externa. Para la variante con motor incluido consultá el [flujo de CI](../../.github/workflows/opendots-preview.yml).

Desde esta carpeta, usá una CLI existente y un caché de Cargo con las dependencias del lockfile. Si reutilizás el kit GNU de Studio, indicá también el directorio que contiene gcc y dlltool.

~~~powershell
$env:OPENDOTS_TAURI_CLI = '<ruta a @tauri-apps/cli/tauri.js>'
$env:OPENDOTS_BUILD_KIT = '<directorio del kit Rust de Studio>'
$env:OPENDOTS_GNU_BIN = '<directorio bin de MinGW GNU>'
$env:CARGO_NET_OFFLINE = 'true'
npm test
npm run build:preview -- --target x86_64-pc-windows-gnu
~~~

OPENDOTS_BUILD_KIT y OPENDOTS_GNU_BIN son opcionales si el toolchain ya está en PATH. CARGO_HOME y CARGO_TARGET_DIR admiten directorios propios para aislar el caché y los artefactos. El instalador queda en `src-tauri/target/x86_64-pc-windows-gnu/release/bundle/nsis/`. `npm run build` conserva la compilación sin instalador.

npm test usa Node 24 con un npm asociado. Para comprobar el código real de OpenDots en producción, la bitácora documenta el ensayo separado con OPENDOTS_ISOLATED_ROOT.

[Arquitectura y fases siguientes](ARCHITECTURE.md) · [Evidencia de Fase 3](../../docs/progress/2026-12-27-opendots-desktop-phase3.md) · [Validación gráfica y consumo](../../docs/progress/2026-12-28-opendots-desktop-phase31.md) · [Perfiles y conexiones](../../docs/progress/2026-12-28-opendots-desktop-phase4.md)

## Actualizar el parche de una instalación externa

Cerrá Desktop desde la bandeja y compilá los artefactos de producción de OpenDots con el parche actualizado aplicado sobre `2f2884d`. Si la instalación ya tiene el parche anterior, conservá una copia de sus archivos de programa antes de actualizar. Copiá los módulos del cambio (`gateway_managed.py` y `native_tools.py`) a `apps/duodecim-agent-lab/` dentro de la carpeta del programa, y el parche actualizado a `patches/`. Las preferencias, el SQLite y los perfiles se conservan en AppData. El ejecutable no necesita recompilarse para este cambio.

La búsqueda pública de un Dot en SQLite usa Parallel por defecto y requiere permisos de investigación. Si se selecciona el proveedor de navegador, la lectura web requiere su URL y credencial configuradas. [Validación de búsqueda, lectura y embeddings](../../docs/progress/2026-12-29-opendots-desktop-preview-update.md).
