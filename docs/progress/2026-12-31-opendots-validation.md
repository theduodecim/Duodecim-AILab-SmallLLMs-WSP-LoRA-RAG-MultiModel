# OpenDots Desktop · validación de actualización y seguimiento

El flujo genera una referencia de prueba 0.2.0 con el código actual y la lista anterior de recursos. Instala esa referencia y aplica la Preview 0.2.1 en el mismo destino. El primer intento falló con código 2 al encontrar el motor instalado. La revisión prepara el nuevo motor en una carpeta lateral y comprueba los puntos de entrada antes del intercambio. Si el directorio anterior sigue presente, exige la marca del instalador. Conserva el gateway anterior en una carpeta con sufijo .previous cuando sigue instalado y ya no se distribuye en el paquete actualizado.

La prueba compara el hash de preferencias y comprueba que SQLite conserve un cero y un valor desconocido junto con la integridad de la base. Es un ensayo sobre datos sintéticos. No valida todas las rutas de actualización, una interrupción durante el proceso ni la migración de instalaciones externas.

En Cloud Linux pasó la prueba de lectura desde una conversación nueva tras el reinicio. Se comprobaron fuente, intención, autorización pendiente, diferencia entre cero y dato desconocido y repetición del turno sin otra solicitud de inferencia. El proveedor simulado recibió once solicitudes. Esto prueba la entrega de evidencia al proveedor. La clasificación semántica con un modelo real, el acceso a redes sociales y la edición directa de hojas de cálculo quedan fuera de esa comprobación.

## Preview 0.3.0

El ensayo de SQLite usa el servidor compilado con proveedor y MCP simulados. Una tarjeta de página admite rechazo y descarta respuestas ajenas o duplicadas. Una herramienta sin marca de lectura genera una solicitud pendiente. El endpoint de aprobación ejecuta los argumentos almacenados y rechaza repetir la operación con otro identificador. El reinicio comprueba la detección de voz y Composio sin activar Intelligence ni Slack. Quedan pendientes las pruebas con servicios reales y la interacción manual con las tarjetas en WebView2.

## 2027-01-01 · OpenBot en Desktop 0.3.1

[Operación y permisos](../../apps/opendots-desktop/OPENBOT.md). Se conserva la revisión original de OpenDots y se empaquetan las recetas de Docker, sin imágenes ni secretos. Se agregó la opción local al arranque del motor incluido. La selección externa conserva la configuración de la 0.3.0. El perfil del modelo sigue siendo independiente.

- Cloud Linux compiló el proyecto TypeScript. Pasaron 84 pruebas de computadora y páginas y siete del cliente Desktop. El ensayo local SQLite pasó con el proveedor controlado. Hybrid + Laya se omitió. El almacenamiento del entorno de Cloud se agotó durante la construcción de Chromium. Se trasladó el ensayo Docker al runner de Linux.
- En la primera corrida Docker con dos Dots, el navegador rechazó navegar al reanudar sin una captura nueva. La segunda pasó la comprobación de persistencia de la cookie, el archivo, el control humano y las restricciones de permisos. También detectó una falla al recoger la respuesta de una tarea con múltiples llamadas. La respuesta final comparte el identificador del asistente que emitió las llamadas y puede preceder a sus resultados en SQLite. El ejecutor ahora valida ese identificador a partir del texto posterior a la última llamada. Se reprodujo y se comprobó la corrección con un servicio de diagnóstico local.
- La prueba de CI de Linux usa contenedores reales y una web de prueba dentro del Dot. La ejecución con reloj utiliza el proveedor de texto, MCP y Parallel controlados. Verifica seis operaciones encadenadas, persistencia y la próxima fecha de ejecución. El ensayo de Windows cubre el instalador y el funcionamiento predeterminado sin Docker. Son ensayos separados.
- Quedan por medir el arranque de Docker Desktop desde Windows con WSL2, la interacción manual en WebView2, el comportamiento con el modelo remoto y fuentes externas, el consumo en la notebook y el transporte de la VPS. No se usaron perfiles personales ni cuentas externas.

## Preview 0.3.2

Se añadió la ruta de Docker Desktop por usuario a la detección de OpenBot. Falta validar el arranque en la notebook.

Preview 0.3.2 · El chat muestra las acciones de computadora antes de la respuesta, permite plegarlas y admite tablas GFM. El panel muestra los 30 eventos más recientes primero. Pendiente de validación visual en Windows.
