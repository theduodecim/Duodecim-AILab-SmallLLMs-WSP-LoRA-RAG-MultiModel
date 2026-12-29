# OpenDots Desktop Preview · herramientas y búsqueda en modo local · 29 de diciembre de 2026

## Comportamiento

El gateway administrado distingue conversación, inventario y solicitudes de ejecución. El inventario se obtiene de las herramientas que OpenDots ofreció para ese Dot. Una solicitud de ejecución se limita a herramientas compatibles y Laya conserva la selección. Los resultados de lectura y búsqueda se presentan como evidencia. Una lista vacía, una referencia ambigua y un fallo del proveedor tienen respuestas distintas.

El modo SQLite conserva las herramientas nativas de lectura y sus permisos. La lectura de una página usa su identificador o título verificable, la página activa o una coincidencia única en el espacio autorizado. Una coincidencia ambigua solicita aclaración. La búsqueda y la lectura públicas reutilizan los proveedores existentes bajo los permisos del Dot y del espacio de trabajo. La integración de Parallel utiliza el [endpoint oficial de MCP](https://parallel.ai/mcp) y envía la consulta solicitada, no la conversación ni la memoria local.

## Verificación

- Con el ejecutable instalado y un perfil aislado, OpenDots respondió en español a «Hola», devolvió 4 y respetó «OK» sin abrir herramientas. El inventario coincidió con las herramientas ofrecidas por el servidor.
- Laya seleccionó el listado y la lectura de páginas en un espacio sintético. OpenDots resolvió una página sin ID y devolvió su contenido autorizado. El control con un espacio vacío terminó con «No hay páginas en este espacio».
- Laya eligió `search_web` para la búsqueda real de DuodecimStudio. Parallel devolvió fuentes que incluyeron el sitio de DuodecimStudio. Una segunda solicitud ejecutó `read_public_page` y leyó el contenido de [la portada pública](https://landing.duodecimstudio.com.ar). Ambas mostraron extractos con sus enlaces.
- El gateway autenticado sirvió chat y recuperación contextual con el mismo Hybrid. Se comprobó un vector de 1.024 componentes y una recuperación correcta con un título explícito. En un control de paráfrasis, el documento correcto quedó detrás de uno irrelevante. La prueba no establece calidad semántica general.
- Se comprobó el arranque en segundo plano, la navegación de WebView2 y la persistencia de turnos y una memoria en SQLite aislado. El gateway conserva la validación de argumentos y el cierre de procesos propios. Pasaron 16 pruebas automatizadas del gateway.
- La actualización localizada mantuvo el ejecutable NSIS instalado. Se reemplazaron los dos módulos Python del gateway, el parche distribuido y los cuatro módulos de servidor de OpenDots con su fuente. Se conservaron el historial personal, las preferencias, los archivos de configuración y sus credenciales.

El modo SQLite conserva sus límites anteriores para escrituras de páginas mediante herramientas, voz, Slack y tareas programadas. La recuperación utiliza contexto del turno y no agrega un índice semántico persistente de conversaciones o memoria. La disponibilidad y los límites de la búsqueda dependen del proveedor seleccionado.
