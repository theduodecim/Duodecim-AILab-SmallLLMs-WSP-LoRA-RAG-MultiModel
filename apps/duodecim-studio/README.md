# Duodecim Studio · Music Lab 0.2.1

Aplicación de composición para Windows x64 en una copia de investigación configurada. [Arquitectura](ARCHITECTURE.md) · [Plan](../../ROADMAP.md#duodecim-studio) · [Evidencia inicial](../../docs/progress/2026-12-20-studio.md) · [Segunda sesión](../../docs/progress/2026-12-20-studio-02.md)

## Uso diario

Abrí `src-tauri\target\0.2.1\release\duodecim-studio.exe` con doble clic. Conservá los archivos de su carpeta y el proyecto local. La aplicación inicia Node y muestra Music Lab en WebView2. No requiere un navegador externo ni un servidor Vite. El instalador se genera en `src-tauri\target\0.2.1\release\bundle\nsis\Duodecim Studio_0.2.1_x64-setup.exe`. La instalación no traslada el entorno de investigación a otra computadora.

Al abrir, elegí WSP V10, Hybrid o Sin IA. Podés recordar la elección en este perfil y cambiarla desde la cabecera. Studio busca los modelos disponibles y prepara el elegido. La barra indica actividad sin calcular un porcentaje. Si falla el inicio, reintentá o elegí Sin IA. La edición está disponible mientras carga el modelo.

1. Cargá First Contact o creá un borrador con +. Elegí guitarra de seis o siete cuerdas, afinación estándar, drop o personalizada. Los valores MIDI van de la cuerda aguda a la grave.
2. Editá trastes 0–24. Las notas de una columna suenan juntas. Vaciá la columna para crear un silencio. El selector de figura incluye desde redonda hasta semicorchea. Cambiá tempo (40–240 BPM) y métrica (4/4, 3/4 o 6/8) por compás. Usá las flechas para navegar y los botones para añadir, duplicar o borrar compases.
3. Escuchá con el transporte debajo de la tablatura. El volumen, la velocidad de escucha, la distorsión, el metrónomo y el bucle afectan la preescucha local. No cambian el tempo escrito.
4. En Creativo escribí una idea, por ejemplo «Generá un riff de metal moderno de cuatro compases en Si menor a 150 BPM». Revisá los controles y pulsá **Generar fragmento**. La tablatura se actualiza directamente. Usá Reproducir y recorré los compases. Recuperar anterior vuelve a la versión previa en memoria. Guardá las versiones que quieras conservar antes de volver a generar o cerrar.
5. Con IA, los riffs, melodías y estribillos usan la estrategia híbrida. El software reconoce el número de compases en cifras o palabras de uno a dieciséis, BPM numérico y algunos nombres de idea y estilo. Ajustá manualmente afinación, tonalidad y escala. Las demás ideas usan reglas locales. Variación parte de la partitura actual, Cambiar ritmo conserva la secuencia de notas y Transición puede enlazar con una versión de la biblioteca. Acompañamiento propone una parte sobre la voz superior.
6. En Experimental podés consultar texto, comparar respuestas a la misma consigna, elegir una estrategia y examinar la propuesta antes de aplicarla. Consultar SMTR sólo sugiere una ruta. El diagnóstico permite controlar manualmente los servicios e inspeccionar MCP.
7. Guardar agrega una versión con etiquetas y notas. La biblioteca admite favoritos, búsqueda, renombrado, duplicación, comparación y apertura de versiones. Intercambiar JSON permite copiar o importar una partitura v2. Los datos viven en el perfil WebView2 de este equipo. El navegador mantiene otro perfil. Conservá una copia JSON antes de borrar datos del sitio o del perfil.
8. Exportar GP5 pide confirmación. La ruta relativa comienza en `mcp_lab/sandbox/studio-*/`. La apertura con TuxGuitar requiere una segunda confirmación. La inspección MCP está en Experimental.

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

El build normal usa src-tauri/target/release. En esta sesión se configuró CARGO_TARGET_DIR en src-tauri/target/0.2.1 porque Windows tenía abierto el ejecutable anterior. Para reproducir la ruta, configurá esa variable con la ruta absoluta de la carpeta antes de compilar. El argumento opcional `--preview` usa 127.0.0.1:1421 para probar el binario sin ocupar 1420 ni compartir su biblioteca. El puerto de inferencia sigue siendo 8091.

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
