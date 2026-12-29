# OpenDots Desktop · Fase 6 · experiencia de escritorio Windows · 29 de diciembre de 2026

La Fase 5 fue aprobada. Este trabajo parte de `5de2e01` en `feat/opendots-desktop` y mantiene una sola instancia de Hybrid para chat y embeddings, el gateway autenticado, Laya y el modo SQLite de OpenDots. El ensayo se hace en un AppData y un SQLite independientes.

## Comportamiento

| Acción | Resultado previsto |
|---|---|
| Minimizar | Por defecto minimiza a la barra de tareas. La preferencia «Enviar a la bandeja al minimizar» oculta la misma ventana y conserva la sesión de WebView2 y los servicios. |
| Cerrar la ventana | Desktop sigue en la bandeja. De forma predeterminada detiene los servicios propios. «Mantener servicios activos al cerrar la ventana» conserva la sesión y el árbol administrado. |
| Abrir OpenDots | El clic izquierdo y el menú de la bandeja restauran el visor existente. La bandeja también ofrece configuración, carpeta de registros e inicio o reintento. |
| Salir de OpenDots Desktop | El supervisor espera el cierre de OpenDots y detiene Hybrid y el gateway propios. Los Jobs de Windows cubren el cierre forzado. |
| Inicio con Windows | Desactivado de forma predeterminada. El panel registra un valor exclusivo de OpenDots en `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`. El ejecutable se cita con `--background` y conserva los perfiles guardados. |
| Falla de una sesión propia disponible | Un reintento automático por operación, después de cerrar el árbol anterior y esperar dos segundos. Una falla inicial o un segundo fallo quedan visibles para un reintento manual. |

El menú e ícono de Windows usan la versión de `tray-icon` ya presente en el lockfile. Las notificaciones de disponibilidad, recuperación o error se envían a Windows mediante `Shell_NotifyIconW`. El registro indica si Windows aceptó el aviso. La visualización final depende del estado de notificaciones de Windows. [Documentación de la bandeja](https://v2.tauri.app/learn/system-tray/) · [API de avisos de Windows](https://learn.microsoft.com/en-us/windows/win32/api/shellapi/nf-shellapi-shell_notifyiconw) · [Inicio al iniciar sesión](https://learn.microsoft.com/en-us/windows/win32/setupapi/run-and-runonce-registry-keys).

## Método de medición

Las muestras comparan el mismo árbol de procesos por PID y fecha de creación. El porcentaje de CPU utiliza la diferencia de tiempo de procesador sobre el tiempo transcurrido y los ocho procesadores lógicos. La RAM es la suma de los conjuntos de trabajo y puede contar páginas compartidas más de una vez. La VRAM propia usa el contador de memoria dedicada por proceso de Windows. El total de la GTX 1660 Ti de `nvidia-smi` incluye otras aplicaciones de Windows. [Sonda de medición](../../apps/opendots-desktop/tests/measure-desktop.ps1).

## Resultados iniciales en Windows

- El ejecutable x64 arrancó WebView2, OpenDots con SQLite, el gateway y una sola instancia de Hybrid en `8093`. Se devolvió 401 ante solicitudes anónimas en la Fase 5 y se conservó el mismo enlace autenticado. El intento de abrir una segunda copia con el mismo AppData terminó con código 0. El lanzador original continuó. Windows aceptó el aviso nativo de disponibilidad, según el registro del lanzador.
- Desde WebView2 se ejecutó una lectura autorizada con Hybrid + Laya. El registro conservó la llamada `read_space_page`, el resultado correlacionado que contenía `TILO-6842` y `RUN_FINISHED`. El turno terminó antes de que la ventana se ocultara. El registro confirmó «ventana: oculta en la bandeja» y los mismos tres procesos escuchaban después.
- Con la ventana ya oculta se ejecutó un turno real de generación iniciado por la API del mismo OpenDots Desktop. Respondió HTTP 200 y `RUN_FINISHED`. La ventana permaneció oculta durante la muestra y hasta terminar la solicitud.
- Pasaron 22 pruebas Rust y 4 de Node. Dos casos Rust estaban marcados como ignorados. La nueva prueba de recuperación verifica que cae un servidor propio, reaparece una vez con otro PID y, tras la segunda caída, el supervisor se detiene en error. La prueba de preferencias comprueba valores predeterminados, persistencia y recuperación de un archivo ilegible. La prueba de arranque de Windows comprueba la línea de comando con un ejecutable que contiene espacios.

| Estado medido | Intervalo | CPU total propia | RAM del árbol | RAM de Desktop | RAM de WebView2 | VRAM propia | VRAM de la GPU |
|---|---:|---:|---:|---:|---:|---:|---:|
| Ventana visible, sin turno activo | 12,52 s | 0,81 % | 2958,0 MiB | 40,9 MiB | 386,9 MiB | 479,0 MiB | 1367 MiB |
| Minimizada a bandeja, turno iniciado por API | 5,55 s | 1,09 % | 3059,9 MiB | 41,2 MiB | 428,9 MiB | 575,2 MiB | 1442 MiB |
| En la bandeja, en reposo después de la primera lectura | 12,50 s | 0,19 % | 3049,6 MiB | 40,8 MiB | 424,7 MiB | 572,3 MiB | 1451 MiB |

Cada muestra observó 18 procesos propios. Las mediciones se hicieron en una sola sesión después de distintos eventos. Incluyen memoria retenida después de inferir y no aíslan el efecto de ocultar la ventana por sí solo.

## Limitaciones conocidas

Hybrid devolvió en la Fase 5 el JSON completo de la página cuando la consulta solicitaba el código. Se registra como una limitación de la respuesta del modelo. La Fase 6 no investiga ese resultado ni modifica los pesos.

El inicio automático se comprobó desactivado en la cuenta de trabajo. La prueba de línea de comando no sustituye iniciar una sesión nueva de Windows. La recuperación automática se verificó con un servidor sintético y quedó pendiente simular una caída de un servicio del conjunto real.

La ventana del piloto quedó oculta en la bandeja mientras se midió el segundo plano. La herramienta de control no expuso el área de notificación de Windows como ventana. La restauración requiere hacer clic en OpenDots desde el área de notificación o su menú de iconos ocultos. Quedan pendientes la captura exportada del visor restaurado, el ocultamiento mientras un turno de WebView2 sigue activo y el cierre coordinado de esta sesión final por «Salir». El primer arranque del mismo trabajo sí cerró por «Salir» y liberó los tres puertos.

El ejecutable x64 compilado offline se encuentra en `apps/opendots-desktop/src-tauri/target/x86_64-pc-windows-gnu/release/opendots-desktop.exe`. Su SHA-256 es `ef99893af8288316e5283507f5797b5ff5a735cbcb99bcfa20f2a5f749e50e60`.

## Cierre de las validaciones esenciales · 29 de diciembre de 2026

- El piloto real se restauró desde el icono de la bandeja. El historial SQLite del chat seguía visible. Se conservaron dos capturas reales, `01-chat-restaurado.jpg` y `02-preferencias-y-servicios.jpg`, en `apps/opendots-desktop/.local/phase6-ui/`. Los registros de esa sesión también confirman varias restauraciones.
- Para comprobar el orden sin pausar Hybrid ni el gateway, se ejecutó el mismo binario de Windows con un servidor SSE sintético y un perfil WebView2 separado. En el reloj de Windows, el flujo inició en `1798562548251`, el menú nativo minimizó la ventana a la bandeja en `1798562556363` y WebView2 confirmó la recepción de `RUN_FINISHED` en `1798562557135`. El servidor tenía el mismo PID y el visor recibió el final sin reconectar. Este ensayo aísla la continuidad del transporte. Las pruebas con Hybrid + Laya fueron la lectura desde la interfaz original y la inferencia real iniciada por API con el visor oculto, descritas arriba.
- La prueba de salida de la primera sesión real registró Ctrl+C de OpenDots y la detención de Hybrid y el gateway. Después de la interrupción ya no se encontraron ni el lanzador final ni las escuchas en 56743, 8092 y 8093. Ese último registro termina con un intento de recuperación y no acredita que se haya seleccionado «Salir» en esa sesión concreta.
- Se retiró el script temporal que suspendía el gateway y sus marcadores. El ensayo de transporte usó una copia de un fixture de pruebas y sus cambios quedaron fuera del código de producto. Se conservaron las mediciones anteriores.
