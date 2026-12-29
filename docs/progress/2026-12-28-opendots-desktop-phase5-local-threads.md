# OpenDots Desktop · Fase 5 · piloto SQLite · 28 de diciembre de 2026

Implementación posterior a [la auditoría de Intelligence](2026-12-28-opendots-desktop-phase5-followup.md), sobre `feat/opendots-desktop`. La adaptación se conserva como parche reversible para OpenDots `2f2884d`. Se probó en una copia aislada con Node 24.24.0, npm 11.21.3 y el SDK CopilotKit 1.92.0 ya instalado. Intelligence sigue como opción predeterminada. El almacenamiento local es optativo y su selección es independiente del proveedor de inferencia.

## Persistencia y alcance

- El SDK CopilotKit conserva `/api/copilotkit` y el visor conserva `CopilotKitProvider` y el `DotAgent` original. El modo local usa el runtime SSE. La creación, el contexto y la exportación de conversaciones reutilizan WorkspaceStore y PageService.
- Un SQLite inicializado por el piloto guarda mensajes y turnos vinculados a `thread_bindings`. Consultas parametrizadas separan los hilos por dueño. Un marcador y el ID del dueño impiden abrir bases de otras instalaciones o dueños. SQLite mantiene un bloqueo de instancia y lo libera incluso si termina el proceso.
- El runner admite una ejecución por hilo, recupera el historial canónico desde SQLite e ignora cambios del cliente sobre mensajes previos. Los IDs de turno y mensaje evitan volver a ejecutar una operación cuando se retransmite. La reconexión usa una instantánea del historial confirmado y reproduce el flujo activo. Tras una caída se conserva el mensaje ingresado y se marca interrumpido el turno. Las respuestas parciales no confirmadas se descartan.
- La aplicación exige bearer del propietario y conserva el control de origen y el ámbito dueño/Dot/hilo. En el piloto un Dot sólo recibe herramientas de lectura de páginas y Spaces. Conserva además los permisos de memoria de OpenDots. El estado de voz, tareas, Slack y herramientas remotas se mantiene fuera del flujo local.
- La selección del proveedor conserva el contrato OpenAI-compatible. El piloto rechaza redirecciones y sanitiza errores de inferencia y credenciales de sus logs. La prueba real utilizó un proveedor local. No se probó la interoperabilidad con cuentas remotas ni se consumieron cuotas.
- Quedan fuera del piloto la voz, Slack, habilidades remotas, ejecución programada, sincronización, migración de hilos y mutaciones de metadatos de hilos por el SDK. El modo local expone catálogo, mensajes, eventos y estado, según la compatibilidad del SDK. La persistencia relacional todavía no indexa vectores ni agrega memoria semántica.

## Pruebas del piloto

| Prueba | Evidencia |
|---|---|
| Flujo sintético por la API de OpenDots | Creación y consulta de hilos, conversación de varios turnos, streaming, desconexión y reconexión de un flujo activo, historial canónico y deduplicación de IDs. Nueve solicitudes al proveedor sintético. |
| Autorización | Sin bearer, 401. Origen ajeno, 403. Dueño ajeno, sin acceso a la base y al hilo mediante HTTP. El Dot leyó una página autorizada e informó el rechazo en otro Space. Voz y tareas devolvieron 501. |
| Reinicio e integridad | Cierre forzado durante la generación, reapertura de la misma base, historial confirmado recuperado, turno marcado interrumpido y recuperación con otro turno. `integrity_check=ok`, sin errores de claves foráneas. |
| Red y credenciales | El proceso de prueba sólo pudo conectarse al proveedor de inferencia en loopback. Sin conexiones a Intelligence. La sonda verificó que las claves no aparecieron en la base, los argumentos ni la salida de los procesos. |
| Flujo real por la API | OpenDots en modo SQLite, gateway autenticado y Laya Open. Hybrid sirvió chat y embeddings de 1.024 componentes en `8093`. Laya propuso `read_space_page`, OpenDots devolvió el resultado del mismo ID de herramienta y Hybrid informó el código sintético en la respuesta guardada. Esta prueba no usó WebView2. |

La primera prueba real mostró que el turno podía ejecutar la lectura y terminar con la frase artificial «Requested tools». Se ajustó la preparación de mensajes del gateway para que los resultados válidos se agreguen al turno correspondiente y se omitan los mensajes de asistente que sólo transportan una llamada. La repetición verificó el ciclo completo y el texto final. También se ajustó la prueba de seguridad para esperar que Hybrid cargue el modelo antes de probar el rechazo de solicitudes anónimas.

## Regresión

Pasaron las 19 pruebas Rust habilitadas del ejecutable, las 12 del gateway y las cuatro Node de Desktop. Dos casos Rust estaban marcados como ignorados. La prueba de cambio de perfil ahora espera a que el supervisor confirme `Idle` antes de comprobar que el puerto se liberó. La suite de OpenDots en paralelo pasó 354 de 355 con `--maxWorkers=2 --testTimeout=16000`. El caso restante comprueba el vaciado de una cola de telemetría en un plazo fijo. El archivo de prueba y su implementación coinciden con `2f2884d`. Los dos archivos de pruebas de telemetría pasaron sus 18 casos juntos al ejecutarse con un solo worker y el mismo timeout. Las dos mediciones se conservaron por separado.

## Reproducción y servicios administrados

El ensayo de API parte del `dist` compilado de la copia aislada. [Prueba del piloto](../../apps/opendots-desktop/tests/local-threads.test.mjs) · [Parche reproducible](../../apps/opendots-desktop/patches/opendots-2f2884d-local-threads.patch).

```powershell
node --test apps/opendots-desktop/tests/local-threads.test.mjs
.\apps\duodecim-agent-lab\verify-secure-hybrid.ps1 -ArtifactRoot '..\small_llm_test' -PilotNode $node
```

`$node` apunta al ejecutable Node 24 de fnm. Cada ejecución crea una base sintética nueva bajo `apps/opendots-desktop/.local`. El segundo comando utiliza los artefactos locales del laboratorio y el gateway del árbol de trabajo actual. El controlador de pruebas verifica la topología, la autenticación y la identidad de los procesos, y libera las escuchas al salir.

En el ejecutable, la preferencia de almacenamiento y los directorios de servicios se guardan en un archivo de preferencias independiente. El supervisor inicia Hybrid y gateway en Job Objects separados, controla los puertos y usa credenciales por sesión en el entorno. Comprueba primero la identidad de la escucha de Hybrid y luego la disponibilidad y autenticación del gateway. Cierra el servidor OpenDots antes de los dos servicios que inició. La variante administrada usa `LLAMA_API_KEY` del llama.cpp instalado. El controlador de pruebas independiente conserva la verificación anterior basada en un archivo efímero con ACL.

## Ejecución real en Windows

Se compiló el ejecutable x64 de Desktop offline con el kit Rust ya disponible. Para evitar los problemas de GCC y windres con rutas largas, la compilación usó una copia local de MinGW GNU en una ruta corta y el windres LLVM existente. Se conservó el kit original.

- Ejecutable `apps/opendots-desktop/src-tauri/target/x86_64-pc-windows-gnu/release/opendots-desktop.exe`, encabezado PE `8664`, SHA-256 `164b1762a38007574fab25e987ddc206f9eae3b11295b48d935931f3dcb35de5`.
- La primera ejecución expuso que el Job Object cerraba el descriptor de entrada que usa el lanzador de Hybrid para vigilar su controlador. Mantener abierto el descriptor durante la sesión permitió completar el arranque. Durante la salida el supervisor cierra primero OpenDots y libera la entrada de Hybrid para que el propio lanzador termine su servidor. Si no sale, interviene el Job Object.
- En la repetición se verificaron las escuchas de Hybrid `127.0.0.1:8093`, gateway `127.0.0.1:8092` y OpenDots `127.0.0.1:56743`, con `8091` libre. Cada servicio rechazó una prueba HTTP anónima con 401. Los logs registraron la navegación local de WebView2 y se comprobó la aparición del espacio de trabajo después del desbloqueo manual. Desde la API de esa misma instancia gestionada, una solicitud HTTP 200 propuso una lectura, correlacionó el resultado con su único ID de herramienta e informó el código `FARO-5273`. Esa solicitud se envió desde una sonda HTTP.
- Los hashes de `.env` personal y aislado se compararon con sus registros previos y coincidieron. La rama principal siguió en `ca2c002`.

La [captura del acceso de propietario](../../apps/opendots-desktop/.local/phase5-ui/01-acceso-propietario.jpg) corresponde al visor real. El chat desbloqueado y el hilo «Validación gráfica de Fase 5» se identificaron en el árbol de accesibilidad. El visor quedó minimizado durante el relevo y el control de Windows solicitó restaurarlo antes de actuar. Quedan pendientes el envío de la consulta desde WebView2, la captura de esa respuesta y el cierre coordinado de los tres procesos en este ensayo. La sesión aislada se mantiene abierta para completar esas comprobaciones.

## Cierre de la validación gráfica · 28 de diciembre de 2026

Se retomó la sesión aislada del checkpoint `72c17a3` en el mismo binario x64. Después de la restauración manual de la ventana, se abrió el hilo «Validación gráfica de Fase 5» y se envió la consulta desde el cuadro de chat de la interfaz original en WebView2. La consulta pidió el código de una página sintética en un Space autorizado y no incluía el valor.

| Comprobación | Resultado |
|---|---|
| Turno real desde WebView2 | El Dot completó un único turno con Hybrid + Laya. El registro persistido contiene una llamada `read_space_page`, un resultado con el mismo ID de herramienta y el evento final `RUN_FINISHED`. |
| Respuesta visible | El chat mostró `FARO-5273` dentro del JSON completo de la página. La respuesta se basó en el resultado y fue más extensa que el código solicitado. |
| Panel nativo | «Modelos y conexiones» mostró «SQLite local · experimental» y «Hybrid + Laya Open · disponible». |
| Cierre iniciado desde la ventana principal | OpenDots salió tras Ctrl+C, según el registro del supervisor. El registro confirmó el cierre de OpenDots, Hybrid y el gateway. Los 24 procesos del árbol relevado antes del cierre, incluido el lanzador y los procesos WebView2 observados, ya no estaban en ejecución. |
| Puertos después del cierre | Sin escuchas en `8092`, `8093` y `56743`. Fue posible abrir y cerrar una escucha exclusiva temporal en cada puerto y en `8091`, que permaneció libre durante el piloto. |
| Persistencia tras el cierre | SQLite conservó un solo turno para el hilo gráfico, con el mensaje de usuario, la respuesta de asistente y el resultado de herramienta. `integrity_check = ok` y cero infracciones de claves foráneas. Los dos archivos `.env` conservaron sus hashes. |

Las capturas se guardaron en los artefactos locales del árbol de trabajo. [Acceso de propietario](../../apps/opendots-desktop/.local/phase5-ui/01-acceso-propietario.jpg) · [Turno real en WebView2](../../apps/opendots-desktop/.local/phase5-ui/02-turno-real-webview2.jpg) · [Panel nativo](../../apps/opendots-desktop/.local/phase5-ui/03-panel-sqlite-hybrid-laya.jpg).

Esta prueba comprobó el cierre del binario real por su ventana principal. La recuperación tras reiniciar se verificó con datos sintéticos en la prueba de API descrita arriba. Queda pendiente la aprobación de la Fase 5 antes de iniciar la Fase 6.
