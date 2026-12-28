# OpenDots Desktop · Fase 5 · seguridad y propuesta de hilos locales · 28 de diciembre de 2026

Seguimiento de [las pruebas de Fase 5](2026-12-28-opendots-desktop-phase5.md) en `feat/opendots-desktop`. Se completó la autenticación de la conexión local y se auditó la versión aislada de OpenDots `2f2884d`. La propuesta de persistencia aún requiere aprobación.

## Gateway y único proceso Hybrid

El gateway escucha en IPv4 loopback `8092`. Usa por defecto una sola instancia de Hybrid en `127.0.0.1:8093` para catálogo, chat JSON, streaming, generación de argumentos y embeddings. La recuperación conserva el LRU de 256 entradas, coseno, coincidencia léxica y coincidencia por título. Cada gateway tiene su propia caché de embeddings y usa el mismo cliente autenticado para todas las llamadas al motor. El cliente acepta solo tres rutas precisas y reutiliza un transporte sin proxy ni redirecciones.

La entrada administrada requiere dos credenciales efímeras distintas, `DUODECIM_GATEWAY_TOKEN` para el cliente del gateway y `DUODECIM_HYBRID_TOKEN` para acceder a llama.cpp. El arranque verifica que los dos endpoints de inferencia del motor rechacen solicitudes anónimas, el catálogo corresponda a Hybrid y los embeddings autenticados tengan 1.024 componentes. La autenticación del motor cubre las rutas de inferencia. En llama.cpp el catálogo y la salud pueden quedar disponibles como metadatos locales según el build. El catálogo del gateway sí exige bearer. [Opciones de llama.cpp](https://github.com/ggml-org/llama.cpp/blob/master/tools/server/README.md).

La prueba Windows `verify-secure-hybrid.ps1` reutilizó `next_lab/launch.py` y el binario ya instalado. Configuró `LLAMA_ARG_API_KEY_FILE` mediante un archivo temporal creado con ACL exclusiva del usuario de Windows. La prueba verificó la ACL y eliminó el archivo tras comprobar que el motor había cargado la clave. Los argumentos de los procesos no llevaron claves y los procesos recibieron un entorno acotado. Se verificaron la escucha exacta, la ascendencia de los procesos propios, la imagen de llama.cpp, el GGUF y los argumentos de host, puerto y modo embeddings. El gateway se ejecutó en modo de control sin cargar Laya para comprobar el transporte y la protección, que son comunes a los dos modos. [ACL de archivos en Windows](https://learn.microsoft.com/dotnet/api/system.io.filesystemaclextensions).

| Verificación real del enlace | Resultado |
|---|---|
| Topología | Hybrid PID 45284 en 8093, gateway PID 47508 en 8092 y 8091 libre |
| Chat directo sin clave y con clave del gateway | HTTP 401 |
| Embeddings directos con la clave simbólica `local` | HTTP 401 |
| Embeddings directos con la clave de Hybrid | HTTP 200 y 1.024 componentes |
| Catálogo del gateway sin clave y con la clave de Hybrid | HTTP 401 |
| Origen web ajeno | Gateway HTTP 403. La respuesta de salud de llama.cpp omitió el permiso CORS |
| `/slots` de llama.cpp | HTTP 501 con el monitoreo deshabilitado |
| Chat real por el gateway autenticado | HTTP 200 y una respuesta de texto |
| Salida y cierre | Las dos claves estuvieron ausentes de la salida capturada. Los procesos propios se cerraron y se liberaron los puertos |

Pasaron 12 pruebas automatizadas de Python. Cubren el uso de las credenciales solo en el destino local, el rechazo de un backend público, el caché autenticado, el ocultamiento de errores del backend, SSE, alcance de herramientas y correlación. Los experimentos previos de Laya y embeddings quedan como evidencia independiente. El controlador de prueba todavía no pertenece al supervisor de Desktop. No se probó adopción de procesos externos. La protección por ACL y bearer delimita usuarios y clientes autorizados de loopback, dentro del modelo de confianza de la misma cuenta de Windows.

## Dependencias reales de Intelligence

Se leyó el código y el paquete instalado `@copilotkit/runtime` 1.92.0 en la copia aislada. Se inspeccionaron los esquemas, sin consultar datos de la instalación personal ni servicios remotos. `src/server/index.ts` abre `Store` y `WorkspaceStore` sobre `DATABASE_PATH` mediante `node:sqlite`.

| Función | Estado que reside en SQLite | Dependencia efectiva / impacto del modo local |
|---|---|---|
| Dots, Spaces y páginas | `dots`, `spaces`, `dot_spaces`, `pages`, revisiones, enlaces y revisiones de página | CRUD y permisos son locales. La conversación vinculada a una página usa `PageService.getOrCreateThread`, y guardar una conversación como página pide historial al backend de hilos. |
| Conversaciones y reanudación | `thread_bindings` conserva ID, dueño, Dot, título y vínculo de aprendizaje. `page_threads` conserva reserva y vínculo de página | `Platform.createConversation` crea el hilo en Intelligence antes de enlazarlo. Los mensajes, eventos de ejecución, estado y reanudación del runtime dependen del backend remoto. El origen actual no tiene una tabla general de historial de chat. |
| Interfaz y cliente de chat | El estado de sesión del propietario y preferencias de interfaz siguen su flujo actual | `CopilotKitProvider` usa `/api/copilotkit`. `Chat` conecta, ejecuta y cancela por `threadId` y Dot. El bloqueo de configuración usa `setup.missing`. La ruta de inferencia usa el proveedor configurado aparte de Intelligence. |
| Memoria y aprendizaje | `memories` conserva texto local. Los permisos globales y por Dot gobiernan su lectura. La configuración de aprendizaje guarda el identificador del contenedor | Los contenedores, las habilidades entregadas por Intelligence y el aprendizaje asistido pertenecen al servicio. La memoria local puede seguir funcionando con sus permisos actuales. |
| Tareas programadas | `tasks`, `runs`, `events`, horarios, leases y vínculo `task_threads` | Se programan en SQLite. La ejecución actual llama a `Platform.turn` y a `IntelligenceAgent` vía WS. El modo local necesita un ejecutor de turnos programados propio. Durante el piloto, esas tareas quedarían sin ejecutar. |
| Voz, Slack y conexiones | Las llamadas de voz, transcripciones parciales, permisos de equipo, conexiones y aprobaciones tienen tablas locales | Voz consulta el historial y llama a turnos de compute. Slack usa Channels ligado a Intelligence. Voz Realtime, Composio, Parallel y conexiones externas tienen proveedores y permisos propios. Se mantendrían desactivados en el primer piloto local. |

### Prueba del contrato SSE incluido

Se ejecutó un ensayo en memoria con un agente sintético, la versión instalada de `CopilotRuntime` y su `InMemoryAgentRunner`. El proceso tenía bloqueadas sus conexiones de red. Se llamó al handler en proceso, sin abrir un puerto y sin usar Intelligence.

- `/info` devolvió 200 y `mode=sse`. La conexión inicial y `/agent/demo/run` devolvieron 200. El flujo contenía el mensaje sintético y `connect` lo reprodujo después.
- La ruta de mensajes devolvió el texto para el dueño. Otro dueño sintético recibió una respuesta 200 sin esos mensajes. Su intento de ejecutar sobre ese hilo devolvió 404 y el agente no corrió.
- El runner incluido conserva el estado en memoria y pierde el historial al reiniciar el proceso. La distribución revisada no tiene `@copilotkit/sqlite-runner` ni `better-sqlite3`. El corredor SQLite documentado por CopilotKit es una opción a evaluar con autorización para dependencias y verificación de las rutas de lectura. [Contrato y persistencia de AgentRunner](https://docs.copilotkit.ai/slack/backend/agent-runner).

## Propuesta reversible para un modo local

1. **Elegir modo por instalación y arranque.** Mantener `intelligence` como modo predeterminado. Probar `local` explícito en la copia aislada con otra ruta SQLite y sin copiar hilos o datos personales. La selección del proveedor de inferencia sigue siendo independiente. El regreso a Intelligence conserva su base y su flujo originales.
2. **Conservar el contrato del navegador.** Montar el runtime SSE instalado en la ruta existente. Reutilizar `DotAgent` y `CopilotKitProvider`, `RunAgentInput` y los eventos AG-UI. Separar creación y lectura de hilos en un adaptador que también pueda usar `PageService`. Cambiar la comprobación de disponibilidad para que describa el transporte que se eligió. El modo local no necesita una llave ficticia de Intelligence. Los creadores, el buscador de historial y las sugerencias deben consultarse según el backend activo.
3. **Añadir persistencia local explícita.** Empezar por comprobar conectar, enviar, reconectar y detener en modo temporal. Luego implementar un `AgentRunner` duradero sobre `node:sqlite`, o evaluar el runner oficial. Usar un esquema aditivo de hilos, mensajes y eventos de ejecución. Registrar IDs estables de turno, mensaje y herramienta, estado terminal y orden. Persistir en transacciones cortas. Al arrancar, marcar como interrumpidos los turnos incompletos y conservar el historial confirmado. Una reconexión reproduce eventos y no vuelve a ejecutar herramientas. Deben verificarse los contratos de `threads`, `messages`, `events`, `state`, `archive`, `PATCH` y `DELETE` que serán accesibles en modo local.
4. **Aplicar los controles actuales antes del adaptador.** Conservar el bearer de propietario, la comprobación de origen, `validateRuntimeScope`, el enlace dueño/Dot/hilo, la ACL de Spaces, los controles de pausa y la aprobación de herramientas. La identidad del SDK debe provenir del servidor tras autenticar la petición, jamás de un encabezado enviado por el cliente. La base debe asociar cada hilo a su dueño y cada mensaje o ejecución a ese hilo. Los IDs, estados y mensajes históricos que envíe el navegador se contrastan con la fuente local. El cliente hacia Hybrid debe rechazar redirecciones en ambas ramas; en este checkpoint solo se cambió el salto gateway→llama.cpp.
5. **Acotar el piloto y probar antes de ampliar.** El primer corte propone chat y lectura autorizada de páginas. Dejar fuera por ahora voz, Channels, habilidades remotas, auto-títulos y la ejecución programada. Probar creación, conversación multivuelta, reapertura después de reiniciar, lecturas y escrituras sujetas a permisos, revocación, stop, duplicados y discrepancia de la correlación de herramientas. Reincorporar tareas únicamente después de verificar un ejecutor local, sus límites y el opt-in del propietario.

La prueba en memoria confirma una vía sin reconstruir la interfaz. La persistencia fiable, creación de hilos, reanudación y ejecución programada abarcan más que un cambio de configuración. Queda pendiente aprobar este alcance antes de alterar el servidor de OpenDots. Hasta entonces también quedan pendientes el supervisor coordinado, el panel, el ejecutable actualizado y las capturas. Los hashes SHA-256 de `.env` de las instalaciones personal y aislada coinciden con sus registros de referencia. También coincide el hash del ejecutable x64 de Fase 4. Tras la prueba quedaron libres `8091`, `8092` y `8093` y no quedó ningún archivo temporal de clave del ensayo.

## Investigación posterior de contexto

La LRU actual es volátil. La recuperación semántica ya verificada ordena registros estructurados que entran al historial y aporta contexto a la generación de argumentos. Quedan como hipótesis un índice de memoria o de conversaciones por dueño, recuperación de páginas solo en Spaces autorizados, preselección de herramientas y menor tamaño de contexto. Cada hipótesis requiere medir cobertura y fidelidad con casos nuevos y claves de invalidación ligadas a revisiones. El mismo Hybrid es el único motor de embeddings previsto. Esta fase no incorporó índices persistentes ni cambió pesos.
