# Duodecim Studio · Music Lab 0.2.3

Aplicación de composición para Windows x64 en una copia de investigación configurada. [Arquitectura](ARCHITECTURE.md) · [Plan](../../ROADMAP.md#duodecim-studio) · [Evidencia inicial](../../docs/progress/2026-12-20-studio.md) · [Segunda sesión](../../docs/progress/2026-12-20-studio-02.md)

## Uso diario

Abrí `src-tauri\target\0.2.3\release\duodecim-studio.exe` con doble clic. Conservá los archivos de su carpeta y el proyecto local. La aplicación inicia Node y muestra Music Lab en WebView2. No requiere un navegador externo ni un servidor Vite. El instalador se genera en `src-tauri\target\0.2.3\release\bundle\nsis\Duodecim Studio_0.2.3_x64-setup.exe`. La instalación no traslada el entorno de investigación a otra computadora.

Al abrir, elegí WSP V10, Hybrid, Remoto o Sin IA. Podés recordar la elección en este perfil y cambiarla desde la cabecera. Studio busca los modelos disponibles y prepara el elegido. La barra indica actividad sin calcular un porcentaje. Si falla el inicio, reintentá o elegí Sin IA. La edición está disponible mientras carga el modelo.

1. Cargá First Contact o creá un borrador con +. Elegí guitarra de seis o siete cuerdas, afinación estándar, drop o personalizada. Los valores MIDI van de la cuerda aguda a la grave.
2. Editá trastes 0–24. Las notas de una columna suenan juntas. Vaciá la columna para crear un silencio. El selector de figura incluye desde redonda hasta semicorchea. Cambiá tempo (40–240 BPM) y métrica (4/4, 3/4 o 6/8) por compás. Usá las flechas para navegar y los botones para añadir, duplicar o borrar compases.
3. Escuchá con el transporte debajo de la tablatura. El volumen, la velocidad de escucha, la distorsión, el metrónomo y el bucle afectan la preescucha local. No cambian el tempo escrito.
4. En Creativo escribí una idea, por ejemplo «Generá un riff de metal moderno de cuatro compases en Si menor a 150 BPM». Revisá los controles y pulsá **Generar fragmento**. La tablatura se actualiza directamente. Usá Reproducir y recorré los compases. Recuperar anterior vuelve a la versión previa en memoria. Guardá las versiones que quieras conservar antes de volver a generar o cerrar.
5. Con IA, los riffs, melodías y estribillos usan la estrategia híbrida. El software reconoce el número de compases en cifras o palabras de uno a dieciséis, BPM numérico y algunos nombres de idea y estilo. Ajustá manualmente afinación, tonalidad y escala. Las demás ideas usan reglas locales. Variación parte de la partitura actual, Cambiar ritmo conserva la secuencia de notas y Transición puede enlazar con una versión de la biblioteca. Acompañamiento propone una parte sobre la voz superior.
6. En Experimental podés consultar texto, comparar respuestas a la misma consigna, elegir una estrategia y examinar la propuesta antes de aplicarla. Consultar SMTR sólo sugiere una ruta. El diagnóstico permite controlar manualmente los servicios e inspeccionar MCP.
7. Guardar agrega una versión con etiquetas y notas. La biblioteca admite favoritos, búsqueda, renombrado, duplicación, comparación y apertura de versiones. Intercambiar JSON permite copiar o importar una partitura v2. Los datos viven en el perfil WebView2 de este equipo. El navegador mantiene otro perfil. Conservá una copia JSON antes de borrar datos del sitio o del perfil.
8. Después de generar o aplicar una propuesta elegí **Exportar y abrir**, **Exportar solamente** o **Seguir editando**. Exportar GP5 vuelve a mostrar la ventana. El archivo usa el título editable sin los prefijos acumulados. Las colisiones piden una nueva autorización. **Abrir último GP5** requiere confirmación y sólo acepta el último archivo intacto de esa sesión.
9. En el ejecutable de Windows, **Elegir carpeta** recuerda el destino entre sesiones y **Abrir carpeta** lo muestra en el Explorador. Usá una carpeta local NTFS sin redirecciones. Por defecto se usa `%USERPROFILE%\Music\Duodecim Studio`. En modo de prueba se usa otro destino bajo `%LOCALAPPDATA%\Duodecim Studio\Preview`. Si usás el frontend de desarrollo sin la ventana nativa, elegí el destino previamente desde el ejecutable.

## Conexiones e investigación

Elegí **Remoto** en el selector de modelos. La primera vez completá los datos y pulsá **Guardar y conectar**. Si falla la prueba, corregí los datos en la misma ventana. Se conserva la configuración anterior. En usos posteriores se verifica la conexión directamente. El engranaje junto a Remoto permite editar los parámetros. El interruptor de Tavily y su engranaje están en la cabecera. Las pruebas pueden consumir crédito. Windows protege las claves para la cuenta actual. Dejá la clave vacía para conservarla al editar sin cambiar la URL. **Olvidar clave** elimina ese perfil.

- **Remoto** requiere una URL base de confianza (HTTPS externo o HTTP de loopback en localhost, 127.0.0.1 o [::1]) que incluya el prefijo de versión si corresponde, clave Bearer, ID de modelo, límite de tokens y temperatura. Se agrega `/chat/completions`. Se espera JSON de chat no transmitido en streaming, con `choices[0].message.content` y soporte para `response_format` de tipo `json_object` al componer. No se garantiza compatibilidad con todos los servidores. Recibe la consigna, los parámetros musicales y el contexto que corresponda. Para comparar, conservá los controles y semilla al cambiar de modelo. El servidor remoto puede ignorar la reproducibilidad.
- El engranaje de Remoto permite configurar una espera de 1 a 240 segundos por consulta (120 por defecto). En una generación remota se muestra el tiempo total y **Cancelar generación**. Cancelar interrumpe la espera y la conexión desde Studio. El proveedor podría completar o cobrar el trabajo ya recibido. Si se informa truncamiento, revisá Max Tokens. En Experimental abrí **Solicitud, respuesta y parámetros** o **Diagnóstico de la solicitud rechazada**. `requestedModel` identifica el alias y `id` el modelo informado por el servidor. La traza contiene datos de la composición. Revisala antes de compartirla.
- **Tavily** empieza apagado. Al habilitar búsqueda automática se envían hasta 320 caracteres de la consigna de cada propuesta con IA y una indicación fija sobre estilo de guitarra. En manual marcá **Consultar Tavily al proponer** en Investigación musical. Desmarcá para terminar el uso manual. La prueba de conexión hace una consulta genérica. Sólo etiquetas musicales filtradas alimentan el modelo. Los títulos y enlaces quedan en el diagnóstico.
- **Investigación musical** aparece en Experimental después de seleccionar una estrategia con IA. La clasificación semántica requiere un motor local que Studio pueda alternar entre embeddings y texto. El encadenamiento es opcional. Revisá **Contexto de la generación** y **Solicitud, respuesta y parámetros**. La similitud no autoriza operaciones MCP. El modo rápido se conserva de forma predeterminada.

Probá «Riff cromático con groove y pedal grave», «Introducción atmosférica con arpegios» y «Riff pesado con silencios sincopados». El [informe 0.2.3](../../docs/progress/2026-12-21-studio-023.md) incluye resultados y límites.

## Componer desde la consigna

Probá «Generá un riff de cuatro compases con acordes B5, G5, D5 y A5, blancas y negras sin palm mute a 150 BPM». En 4/4 se oyen tres ataques por compás, cada uno con dos notas simultáneas. Probá también «Riff de cuatro compases en varias cuerdas con negras, silencios y staccato sin palm mute. Repetí el motivo cada dos compases».

Revisá el resumen debajo de **Parámetros creativos**. Primero escribí la consigna y luego ajustá los controles. Editar la consigna vuelve a interpretar el arreglo.

- **Acordes por compás** admite símbolos como `B5 G5 D5 A5` o `Am F C G`. Se asigna un acorde por compás y la lista vuelve al inicio si hay más compases. Si faltan compases, aumentá la cantidad. No se admiten séptimas, inversiones ni varios cambios dentro de un compás.
- **Patrón rítmico** usa denominadores 1, 2, 4, 8 y 16. En 4/4, `2 4 4` da blanca y dos negras. `4 -4 2` da negra, silencio de negra y blanca. Los patrones cortos se repiten hasta completar el compás. Para un orden exacto, escribí el compás completo. Al elegir otro ritmo se borra el patrón. Silencios reserva la última figura si no hay pausas explícitas.
- **Cuerdas** permite alternar dos cuerdas en líneas individuales. Los acordes usan su propia digitación. **Articulación** admite una técnica global. Natural desactiva los efectos y Auto puede aplicar palm mute a ataques cortos alternos en riffs de metal.
- **Repetir cada** copia el motivo sin variar sus notas. Con una progresión explícita mantiene el ritmo y la articulación sobre los acordes correspondientes. Usá Riff para combinar todos los controles.
- La interpretación reconoce un vocabulario acotado. Cuando la consigna sea ambigua, indicá los símbolos y el patrón en los campos. Se conserva la métrica del editor.

## Entorno y compilación

Node 22.23, npm, WebView2 y una cadena Rust estable de Windows. En un checkout nuevo, desde la raíz:

```powershell
npm ci
cd apps/duodecim-studio
npm ci
npm run tauri dev
# Al cerrar la ventana de desarrollo:
npm run tauri build
```

El build normal usa src-tauri/target/release. En esta sesión se configuró CARGO_TARGET_DIR en src-tauri/target/0.2.3 porque Windows tenía abierto el ejecutable anterior. Para reproducir la ruta, configurá esa variable con la ruta absoluta de la carpeta antes de compilar. El argumento opcional `--preview` usa 127.0.0.1:1421 para probar el binario sin ocupar 1420 ni compartir su biblioteca. El puerto de inferencia sigue siendo 8091.

El binario de desarrollo queda en `src-tauri\target\debug\duodecim-studio.exe`. La compilación registra las rutas de este usuario mediante `npm run configure`. Si se mueve el proyecto o cambia Node, repetí ese comando desde esta carpeta después de reconstruir dist. Para el frontend en navegador se conserva `npm start` en [127.0.0.1:1420](http://127.0.0.1:1420). Cerrá la instancia anterior antes de iniciar otra.

- El wrapper usa el entorno Rust del sistema salvo que exista el kit local en .local. En esta sesión se usaron rustup con perfil minimal y host x86_64-pc-windows-gnu, CARGO_HOME en .local/cargo y RUSTUP_HOME en .local/rustup. WinLibs x64 UCRT con GCC 16.2 se ubicó en %LOCALAPPDATA%\DuodecimBuildKit\mingw64. Usar GNU dlltool desde la primera compilación y una ruta de WinLibs sin espacios. En esta copia portátil se renombraron bin/windres.exe y x86_64-w64-mingw32/lib/default-manifest.o dentro del kit para que GCC conserve el manifiesto Common Controls de Tauri. El wrapper encuentra windres de LLVM MinGW 20261215 en .local/mingw64/bin, después de GNU en PATH. Ese orden evita que LLVM sustituya dlltool. La compilación con MSVC queda sin probar.
- Inferencia opcional. Se requieren la .venv del repositorio, los GGUF y llama.cpp ya preparados según [Next Lab](../../next_lab/README.md), NVIDIA y nvidia-smi. En Experimental, Revisar servicios actualiza la VRAM y el estado del puerto 8091. Studio sólo detiene sus propios procesos.
- Exportación opcional. Prepará el servidor MCP TuxGuitar con bridge Java y configurá su cwd local en [servers.json](../../mcp_lab/servers.json). No publiques cambios de rutas personales. Se necesita un JDK 17+ en PATH y TuxGuitar con el plugin GTP en Program Files/tuxguitar o TUXGUITAR_HOME. Las preescuchas y la biblioteca funcionan sin MCP.

## Pruebas desde esta carpeta

- `npm test` ejecuta las pruebas sin iniciar inferencia ni exportar por defecto.
- `$env:STUDIO_EXPORT_TEST='1'` autoriza crear GP5 de regresión durante test y smoke. First Contact se compara byte por byte con el histórico.
- `$env:STUDIO_ENGINE_TEST='1'` habilita en test la prueba de inicio y cierre de motores reales. Cerrá Studio y dejá libres 1420 y 8091 antes de ejecutarla. Requiere dist compilado. Desactivá las variables al terminar.
- `npm run smoke` usa Edge con perfil efímero y requiere Studio activo en 1420. Comprueba interfaz y señal del grafo Web Audio.
- `node creative-smoke.mjs` con STUDIO_ENGINE_TEST=1 usa el backend de una instancia de prueba sin actividad. Verifica la elección recordada, generación, cambio de modelo y retorno al modo sin IA. No ejecutar contra una sesión de trabajo.
- `node riff-smoke.mjs` con STUDIO_ENGINE_TEST=1 requiere Hybrid ya activo en modo texto. Verifica cuatro compases, señal de audio, edición y recuperación. Con STUDIO_EXPORT_TEST=1 también exporta. Usá `--preview` si Studio se inició con ese argumento.
- `node generator-compare.mjs v10` o `node generator-compare.mjs hybrid` usa el modelo correspondiente ya iniciado en modo texto. Ejecutá uno a la vez.

Para reproducir la comparación con Hybrid activo, ejecutá `node generator-compare.mjs hybrid --chords`. La prueba `node riff-smoke.mjs --preview --chords` verifica las quintas. Cambiá `--chords` por `--motif` para probar repetición y silencios. Aplican las mismas variables de prueba indicadas arriba.

## Musical Knowledge

Piloto local del 22 de diciembre de 2026. Usá Node 22.23 o compatible con node:sqlite, JDK 21, la instalación de TuxGuitar indicada arriba y el entorno de Next Lab. Desde esta carpeta ejecutá `npm start`. El frontend usa el backend local. No hace falta instalar PyGuitarPro para usar Studio.

1. En **Musical Knowledge** ingresá la ruta absoluta de la biblioteca o usá **Elegir carpeta** en escritorio. **Escanear** recorre todos los niveles, lee partituras y actualiza las características. Se recuerda la última raíz escaneada. Al cambiarla se sustituye el catálogo activo.
2. **Actualizar índice** también completa vectores pendientes en 8092. Se liberará el servidor propio de Studio. Cerrá otros servidores llama.cpp antes de empezar. Cancelar conserva el trabajo ya guardado y permite reanudar con otra actualización. Se recalculan hashes para detectar cambios, se reutilizan partituras y vectores conocidos y se retiran entradas ausentes.
3. Buscá por título, artista, técnica o instrumento. Con **Probar recuperación** podés inspeccionar una consigna, por ejemplo «guitarra con palm mute, silencios y quintas a 150 BPM». Revisá puntuaciones, procedencia y marcas frente a inferencias.
4. Volvé a **Home**, elegí un modelo y activá **Musical RAG**. Se inicia desactivado y no interviene en el motor por reglas. En Experimental se puede combinar con interpretación y plan. Tavily se controla por separado. El primer uso puede tardar varios segundos por el cambio de motor. Si faltan embeddings se indica la degradación a criterios musicales.
5. **Diagnóstico musical** muestra consulta, resultados locales, contexto, validación, tiempos y similitud. La alerta se activa al coincidir al menos el 75 % de las ventanas de alturas con una pista. Con menos de cuatro ataques no hay medida. El recuento local tokeniza el bloque musical cuando el servicio lo permite. La estimación por caracteres es aproximada y no mide facturación remota.

El proveedor remoto recibe la consigna y parámetros habituales y, al activar RAG, sólo etiquetas musicales del vocabulario de Studio. Tavily recibe la consulta según su configuración. Evitá incluir datos privados en la consigna. La base, raíz, informe inventory.json y pilotos se guardan en `%LOCALAPPDATA%\Duodecim Studio\musical`. Contienen metadatos y material musical privado sin cifrar. No compartas la base, trazas ni informes. Usá una biblioteca local de confianza. El escáner sólo lee archivos originales y no sigue enlaces.

Para reproducir desde esta carpeta con Studio cerrado, `node index-music.mjs "RUTA_ABSOLUTA"` construye el índice. Abrir la pestaña genera el informe. `node knowledge-smoke.mjs --preview` requiere dist, Edge, índice y puerto 1421 libre. `node musical-compare.mjs` ejecuta A–C. Agregá `--remote` para incluir D y E con el perfil configurado. `node musical-export.mjs "CARPETA_DEL_PILOTO" --confirm` exporta los resultados mediante MCP sin sobrescribir archivos. [Mediciones y límites](../../docs/progress/2026-12-22-musical-rag.md).
