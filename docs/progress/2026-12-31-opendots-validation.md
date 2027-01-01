# OpenDots Desktop · validación de actualización y seguimiento

El flujo genera una referencia de prueba 0.2.0 con el código actual y la lista anterior de recursos. Instala esa referencia y aplica la Preview 0.2.1 en el mismo destino. El primer intento falló con código 2 al encontrar el motor instalado. La revisión prepara el nuevo motor en una carpeta lateral y comprueba los puntos de entrada antes del intercambio. Si el directorio anterior sigue presente, exige la marca del instalador. Conserva el gateway anterior en una carpeta con sufijo .previous cuando sigue instalado y ya no se distribuye en el paquete actualizado.

La prueba compara el hash de preferencias y comprueba que SQLite conserve un cero y un valor desconocido junto con la integridad de la base. Es un ensayo sobre datos sintéticos. No valida todas las rutas de actualización, una interrupción durante el proceso ni la migración de instalaciones externas.

En Cloud Linux pasó la prueba de lectura desde una conversación nueva tras el reinicio. Se comprobaron fuente, intención, autorización pendiente, diferencia entre cero y dato desconocido y repetición del turno sin otra solicitud de inferencia. El proveedor simulado recibió once solicitudes. Esto prueba la entrega de evidencia al proveedor. La clasificación semántica con un modelo real, el acceso a redes sociales y la edición directa de hojas de cálculo quedan fuera de esa comprobación.

## Preview 0.3.0

El ensayo de SQLite usa el servidor compilado con proveedor y MCP simulados. Una tarjeta de página admite rechazo y descarta respuestas ajenas o duplicadas. Una herramienta sin marca de lectura genera una solicitud pendiente. El endpoint de aprobación ejecuta los argumentos almacenados y rechaza repetir la operación con otro identificador. El reinicio comprueba la detección de voz y Composio sin activar Intelligence ni Slack. Quedan pendientes las pruebas con servicios reales y la interacción manual con las tarjetas en WebView2.
