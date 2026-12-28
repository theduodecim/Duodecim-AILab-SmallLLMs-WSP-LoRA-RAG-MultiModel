# OpenDots Desktop · Fase 3.1 · 28 de diciembre de 2026

Validación gráfica del ejecutable Windows x64 en la rama `feat/opendots-desktop`, sobre `7d1dbcd`. La interfaz original se abrió dentro de WebView2 desde una copia aislada de OpenDots `2f2884d` con datos sintéticos. Se recuperaron las capturas y las mediciones de la sesión del 27 de diciembre. Al reanudar se revisaron Git y las 34 últimas salidas de herramientas previas a la interrupción. Se conservó el ejecutable de producción ya probado.

[Implementación de la Fase 3](2026-12-27-opendots-desktop-phase3.md) · [Guía](../../apps/opendots-desktop/README.md) · [Arquitectura](../../apps/opendots-desktop/ARCHITECTURE.md)

## Diagnóstico y corrección

El supervisor confirmó la escucha de OpenDots en `127.0.0.1:56743`, pero WebView2 devolvió `0x80080005` al crear el visor. El fallo persistía con la creación en un hilo de trabajo. La ruta del perfil era de 247 unidades UTF-16. Con el mismo binario de diagnóstico, el mismo servidor y un AppData más corto, la ventana cargó la interfaz original. La compilación final abrió el visor en el AppData largo con una ruta de perfil de 193 unidades UTF-16.

El cambio local está en `desktop.rs`. Los perfiles nuevos usan `wv/<24 dígitos hexadecimales>`, derivados de la ruta canónica de la instalación. Si un perfil legado ya contiene `EBWebView`, se reutiliza. El registro local `desktop.log` identifica el punto de fallo y permite correlacionar la verificación del endpoint, la creación de la ventana, la configuración y el fin de la navegación. Se conservaron el supervisor, sus permisos y el flujo de creación desde el hilo de trabajo.

## OpenDots original en el visor

| Prueba | Resultado observado |
|---|---|
| Instalación guardada y transición | Recuperó la copia aislada, ejecutó `npm start` y mostró la interfaz original. La primera navegación local finalizó 8,04 s después de iniciar el ejecutable. |
| Secciones y rutas | Se abrió el espacio «Prueba aislada 3.1», se visitó la página «Ruta local de prueba» en su ruta interna y se navegó a la sección de actividad. |
| Tamaño de ventana | La ventana se redimensionó de 1242 × 852 a 1016 × 852, se maximizó a 1920 × 1032 y se restauró. El visor conservó la página. |
| Persistencia | Tras cerrar y volver a abrir, el ejecutable recuperó la instalación y arrancó el servidor. Persistieron el tema oscuro en el perfil WebView2 y el espacio sintético en SQLite. |
| Ventanas y duplicados | El menú nativo abrió una ventana local de configuración. Al cerrar esa ventana, el visor siguió visible. El segundo lanzamiento con el mismo AppData salió y el primero siguió activo. |
| Cierre normal | El registro confirmó Ctrl+C en el árbol propio. Tras cerrar el ejecutable se liberó el puerto de producción aislado. |
| Token de propietario | El ensayo HTTP de Fase 3 obtuvo 401 sin token y 200 con un bearer sintético en `/api/workspace`. En Fase 3.1 se verificó que el formulario original aparece dentro del visor cuando el servidor exige el token. El desbloqueo interactivo y la comprobación de que el formulario vuelve tras cerrar requieren introducir el token sintético manualmente. |

Capturas de la interfaz original con datos sintéticos.

- [Inicio de OpenDots](evidence/opendots-phase31/opendots-inicio.jpg)
- [Página en una ruta interna con la ventana maximizada](evidence/opendots-phase31/opendots-pagina.jpg)
- [Tema oscuro después de cerrar y reabrir](evidence/opendots-phase31/opendots-tema-persistente.jpg)

## Endpoints sintéticos dentro de WebView2

Se utilizó el mismo ejecutable de lanzamiento y un AppData independiente. El servidor de pruebas se levantó en `127.0.0.1:56843`. El enlace externo apuntó al puerto `56844` del mismo fixture.

| Prueba | Resultado observado |
|---|---|
| Navegación y autenticación | Las rutas `/` y `/second` se abrieron en la misma ventana. Se observó 401 sin token y 200 tras guardar el bearer sintético en `SessionStorage`. El bearer siguió activo al navegar dentro del mismo visor. |
| Almacenamiento | Al cerrar todo el ejecutable y volver a abrir, `LocalStorage` seguía presente. `SessionStorage` y su token habían desaparecido y el servidor volvió a responder 401. |
| Cookies | Ambas cookies se recibieron y acompañaron la navegación interna. Tras dos cierres completos, el visor reabierto dejó de enviar ambas. En la segunda comprobación se observó una fila de cookie persistente en el archivo SQLite del perfil antes de reabrir. La causa de la falta de reenvío quedó sin determinar. |
| Enlace externo | El navegador del sistema llegó a `56844/external` y el servidor registró la visita. La ventana del visor conservó la ruta y el origen iniciales. |
| IPC privilegiado | API global ausente. El ACL de Tauri denegó `server_status` y `stop_server` desde la página de loopback. |
| SSE y WebSocket | WebView2 recibió dos fragmentos SSE separados por 352 ms y el mensaje WebSocket esperado. |
| Caída y recuperación | Tras la salida intencional del proceso con código 17, el visor se retiró y quedó la pantalla de inicio con **Reintentar**. Al pulsar el botón, el supervisor inició un proceso con otro PID y volvió a aparecer el visor. |
| Cierre tras recuperación | Ctrl+C detuvo el árbol propio y se liberaron ambos puertos de prueba. |

[Captura del fixture en WebView2](evidence/opendots-phase31/fixture-webview2.jpg)

## Consumo de recursos

Muestra en reposo del ejecutable funcional con el OpenDots original aislado y el visor ya abierto. Se identificaron 11 procesos en el árbol. Se midieron conjuntos de trabajo en Windows y el delta de CPU durante 6,1 s.

| Medición | Resultado |
|---|---:|
| Lanzador | 40,0 MiB |
| WebView2, seis procesos | 369,5 MiB de conjunto de trabajo sumado · 108,8 MiB privados |
| Node que servía OpenDots | 116,2 MiB |
| Árbol completo, incluidos npm y procesos auxiliares | 592,5 MiB de conjuntos de trabajo sumados · 222,9 MiB privados |
| CPU en reposo, normalizada por procesadores lógicos | 0,13 % |
| Desde el lanzamiento hasta la primera navegación local finalizada | 8,04 s |

La suma de conjuntos de trabajo puede contar páginas compartidas varias veces. Los 222,9 MiB privados también proceden de esa muestra del árbol completo. Se trata de una medición en reposo, con un único arranque cronometrado.

## Regresión e integridad

- `npm test`, con Node 24.24.0 y npm 11.21.3 de fnm, pasó 16 pruebas Rust y 3 de Node. Incluye perfiles de visor y preservación del legado, orígenes, arranque, conflictos, identidad, duplicados, timeout, recuperación, inyección de las tres variables y cierre forzado del árbol. El caso auxiliar ignorado del cierre forzado se ejecuta como subproceso del ensayo correspondiente.
- El ensayo Rust de producción aislada se ejecutó por separado y pasó. Verificó arranque, instancia externa, conflicto, timeout y reintento, cierre propio e integridad de `.env`.
- Los SHA-256 de los archivos `.env` personal, aislado y sintético coinciden con sus referencias. Se reutilizaron herramientas y dependencias locales.
- Ejecutable `apps/opendots-desktop/src-tauri/target/x86_64-pc-windows-gnu/release/opendots-desktop.exe`. Encabezado PE para x64 (`8664`). SHA-256 `99bd55111d8189bd2753a5fd13eacccaf35955a8e0b5137372d27c249e3b8eb8`.

## Límites de la validación

La reducción de la ruta del perfil se verificó en el AppData usado en el ensayo. Rutas base más largas quedan fuera de esa prueba. La cookie persistente del fixture requiere diagnóstico adicional si una integración futura depende de ella. La prueba de transporte en el visor usó endpoints sintéticos. SSE y WebSocket con CopilotKit Intelligence, Hybrid o Laya quedan para una integración autorizada. Los perfiles de modelo, las credenciales y la validación de proveedores corresponden a la Fase 4, pendiente de aprobación.

## Seguimiento de autenticación y cookies · 28 de diciembre de 2026

### Sesión de propietario en OpenDots original

Tras el desbloqueo manual con el token sintético, el visor de `127.0.0.1:56743` mostró el espacio «Prueba aislada 3.1» y permitió abrir su ruta protegida y ver la página sintética. El cierre normal terminó el árbol propio mediante Ctrl+C y liberó el puerto. Se reabrió el mismo ejecutable con el mismo AppData y la misma configuración persistida. El supervisor inició otro proceso de OpenDots y WebView2 mostró de nuevo el formulario de propietario. Una comprobación HTTP aparte del visor obtuvo 401 sin token y 200 con el token sintético en `/api/workspace`. El código original guarda el token en `sessionStorage` y el servidor aplica el control de acceso.

### Recarga de la cookie persistente del fixture

Se usaron el mismo ejecutable, el mismo servidor sintético en `127.0.0.1:56843` y WebView2 Runtime `159.0.4402.78`. El fixture emite una cookie persistente `HttpOnly` con `Max-Age=3600` y otra de sesión. Ambas se enviaron en la sesión que las creó. Tras cada cierre normal se leyó solo la metadata de las cookies sintéticas en SQLite, con el perfil cerrado y la base en modo de solo lectura. La cookie persistente estaba en disco y seguía vigente antes de reabrir en los cuatro casos.

| Unidad y perfil aislado | Longitud de la ruta del perfil en UTF-16 | Cookie persistente tras reabrir |
|---|---:|---|
| C · corto | 90 | Se envió y la fila quedó en SQLite |
| I · corto | 91 | Se envió y la fila quedó en SQLite |
| I · largo, fixture original | 199 | Ausente del HTTP y de SQLite |
| C · largo, perfil nuevo | 199 | Ausente del HTTP y de SQLite |

En todos los casos persistió `LocalStorage`, se vació `SessionStorage`, desapareció la cookie de sesión y la API sintética volvió a responder 401. En el perfil largo de I, la cookie persistente se escribió a las 17:11:07 UTC y vencía a las 18:11:07 UTC. La reapertura ocurrió antes de las 17:12:19 UTC y el registro de red mostró la carga del almacén sin que la cookie llegara a incluirse en la solicitud. En C se reprodujo el mismo descarte en un perfil nuevo de 199 unidades. Los controles cortos funcionaron en ambos volúmenes NTFS.

La prueba sitúa la pérdida en la recarga del almacén de WebView2 con las rutas largas ensayadas. Se descartaron el vencimiento, la falta de escritura y el cambio de origen. El registro de red y la inspección de SQLite no identifican qué operación interna descarta la cookie ni fijan una longitud máxima general. El código de Chromium documenta varias condiciones de descarte al recuperar filas, por lo que atribuir este caso a una de ellas requiere evidencia adicional. [Perfil y datos de usuario en WebView2](https://learn.microsoft.com/microsoft-edge/webview2/concepts/user-data-folder) · [Almacén de cookies de Chromium](https://chromium.googlesource.com/chromium/src/+/HEAD/net/extras/sqlite/sqlite_persistent_cookie_store.cc).

La instrumentación se aplicó solo a procesos de prueba. La autenticación de OpenDots, el ejecutable y los SHA-256 de los tres archivos `.env` conservaron sus valores. Se cerraron las instancias aisladas y se liberaron los puertos 56743, 56843 y 56844. Sigue pendiente verificar el transporte con servicios reales y determinar el límite y la causa interna del descarte si una integración requiere cookies persistentes con rutas largas. La Fase 4 queda pendiente de aprobación.
