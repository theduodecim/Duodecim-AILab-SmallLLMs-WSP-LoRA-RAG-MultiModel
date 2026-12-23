# Musical Knowledge

| Carpeta | Contenido |
|---|---|
| src/ | Lector de TuxGuitar, inventario, análisis musical, SQLite, vectores y recuperación |
| ui/ | Pestaña de Studio y estilos |
| tests/ | Pruebas del módulo y recorrido en Edge |
| experiments/ | Piloto comparativo A–E y exportador GP5 |
| docs/ | Evidencia y límites del piloto |
| private/ | Datos locales excluidos de Git, incluidos los resultados de los experimentos |

## Datos locales

Studio resuelve la ruta a partir de este módulo. `private/library.sqlite` contiene partituras normalizadas, fragmentos e índices de vectores. `private/root.txt` recuerda la biblioteca original, `private/inventory.json` contiene el informe y `private/pilot-*/` conserva las mediciones, trazas y archivos de escucha. No hace falta reindexar tras mover el proyecto completo.

La migración conservó el directorio anterior en `%LOCALAPPDATA%\Duodecim Studio\musical` como respaldo estático. Sólo esta rama escribe en la ubicación nueva. Con Studio cerrado, para restaurar una copia en otro equipo copiá la carpeta privada completa a una ubicación vacía. Git no respalda esos datos. Evitá `git clean -x`, agregar archivos a la fuerza o publicar un ZIP del árbol de trabajo. No guardes datos en las carpetas de código.

## Uso

Piloto local del 22 de diciembre de 2026. Usá Node 22.23 o compatible con node:sqlite, JDK 21, la instalación de TuxGuitar de la [guía de Studio](../apps/duodecim-studio/README.md) y el entorno de Next Lab. Desde la raíz del proyecto ejecutá `npm --prefix apps/duodecim-studio start`. El frontend usa el backend local. No hace falta instalar PyGuitarPro para usar Studio.

1. En **Musical Knowledge** ingresá la ruta absoluta de la biblioteca o usá **Elegir carpeta** en escritorio. **Escanear** recorre todos los niveles, lee partituras y actualiza las características. Se recuerda la última raíz escaneada. Al cambiarla se sustituye el catálogo activo.
2. **Actualizar índice** también completa vectores pendientes en 8092. Se liberará el servidor propio de Studio. Cerrá otros servidores llama.cpp antes de empezar. Cancelar conserva el trabajo ya guardado y permite reanudar con otra actualización. Se recalculan hashes para detectar cambios, se reutilizan partituras y vectores conocidos y se retiran entradas ausentes.
3. Buscá por título, artista, técnica o instrumento. Con **Probar recuperación** podés inspeccionar una consigna, por ejemplo «guitarra con palm mute, silencios y quintas a 150 BPM». Revisá puntuaciones, procedencia y marcas frente a inferencias.
4. Volvé a **Home**, elegí un modelo y activá **Musical RAG**. Se inicia desactivado y no interviene en el motor por reglas. En Experimental se puede combinar con interpretación y plan. Tavily se controla por separado. El primer uso puede tardar varios segundos por el cambio de motor. Si faltan embeddings se indica la degradación a criterios musicales.
5. **Diagnóstico musical** muestra consulta, resultados locales, contexto, validación, tiempos y similitud. La alerta se activa al coincidir al menos el 75 % de las ventanas de alturas con una pista. Con menos de cuatro ataques no hay medida. El recuento local tokeniza el bloque musical cuando el servicio lo permite. La estimación por caracteres es aproximada y no mide facturación remota.

El proveedor remoto recibe la consigna y parámetros habituales y, al activar RAG, sólo etiquetas musicales del vocabulario de Studio. Tavily recibe la consulta según su configuración. Evitá incluir datos privados en la consigna. La base, raíz, informe inventory.json y pilotos se guardan en `RAG/private/`. Contienen metadatos y material musical privado sin cifrar. No compartas la base, trazas ni informes. Usá una biblioteca local de confianza. El escáner sólo lee archivos originales y no sigue enlaces.

## Experimentos

Para reproducir desde `RAG/` con Studio cerrado, `node src/index-music.mjs "RUTA_ABSOLUTA"` construye el índice. Abrir la pestaña genera el informe. `node tests/knowledge-smoke.mjs --preview` requiere dist, Edge, índice y puerto 1421 libre. `node experiments/musical-compare.mjs` ejecuta A–C. Agregá `--remote` para incluir D y E con el perfil configurado. `node experiments/musical-export.mjs "CARPETA_DEL_PILOTO" --confirm` exporta los resultados mediante MCP sin sobrescribir archivos. [Mediciones y límites](docs/2026-12-22-musical-rag.md).

## Ensayo remoto v1.1 · 22 de diciembre de 2026

[Informe](docs/v11-investigacion.md) · [Diagnóstico](docs/v11-diagnostico.md) · [Plan de fase 2](docs/v11-fase2.md) · [Reproducir](experiments/v11/README.md). El laboratorio usa la base existente en sólo lectura. No forma parte de la generación de Studio. En este equipo, abrí primero `private/v11b/escucha.zip` y después `private/v11b/index.html`. La carpeta privada no viaja con Git.

## G en Studio · 22 de diciembre de 2026

[Guía y verificación](docs/2026-12-22-studio-g.md). El motor opcional comparte con el ensayo v1.1 el perfil de estilo, los prompts, los esquemas y el intérprete de eventos. La generación usa el índice existente.
