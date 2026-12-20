# Duodecim Studio · Music Lab

Prototipo local de un compás. Desde la raíz del repo, con Node 22.23 y npm, instalá las dependencias de ambos paquetes en una copia nueva.

```powershell
npm ci
npm --prefix apps/duodecim-studio ci
npm --prefix apps/duodecim-studio start
```

Abrí [Music Lab](http://127.0.0.1:1420). La alternativa de escritorio en desarrollo es `npm --prefix apps/duodecim-studio run desktop` con Rust, Cargo, MSVC, Windows SDK y WebView2. Ejecutá sólo una modalidad a la vez. Tauri 2 inicia el mismo servidor con beforeDevCommand. Falta verificar la compilación nativa y diseñar la distribución de Node para producción.

## Flujo

1. Cargá First Contact o usá +. Elegí seis o siete cuerdas, afinación estándar o drop, 40–240 BPM y 4/4, 3/4 o 6/8. Editá los trastes 0–24 en la cuerda grave. Cada nota es una corchea con palm mute. Pasar de ocho a seis notas recorta las dos últimas.
2. Guardar agrega una versión con su consigna al almacenamiento local del perfil. Los perfiles de Edge y WebView2 pueden ser distintos. Al borrar los datos del sitio se pierde el historial.
3. Para texto, iniciá `npm run dev:v10` o `npm run dev:hybrid` desde la raíz en otra terminal con los artefactos locales preparados. Para sugerencias SMTR usá `npm run dev:embeddings` (Hybrid). Detené el proceso anterior antes de cambiar. Actualizá el estado y elegí el modelo activo. El selector valida el destino y no arranca procesos. Se envía la consigna escrita, sin adjuntar la tablatura.
4. Configurá el directorio local de TuxGuitar MCP en [servers.json](../../mcp_lab/servers.json) sin publicar rutas propias. Se requiere el servidor compilado con su bridge Java. Inspeccioná las herramientas en Experimental. Exportar GP5 pide confirmar antes de crear una canción aislada en `mcp_lab/sandbox/studio-*/fragment.gp5`. La interfaz muestra la ruta relativa a la raíz.

## Arquitectura

React y TypeScript → Vite → servidor Node en 127.0.0.1:1420. El mismo origen sirve la interfaz y acepta POST JSON con Host y Origin fijos. Se procesa una operación por vez. Sólo para una máquina local de confianza. Estos controles no autentican a otros procesos locales.

- [inference.mjs](inference.mjs) usa llama.cpp en 8091. Identifica el GGUF por nombre y consulta el modo, con una sonda de embeddings cuando falta el indicador. El launcher existente comprueba hashes. El tiempo mostrado excluye detección e incluye indexación en SMTR. La puntuación combina coseno y coincidencia léxica, sin interpretación probabilística.
- [music.mjs](music.mjs) valida el compás. Usa el manager existente con TuxGuitar únicamente y AJV sobre esquemas descubiertos. La secuencia de cinco escrituras es fija. El router sólo propone acciones. No hay ejecución dinámica desde texto.
- Los módulos futuros Model Lab, Agent Lab y Document Lab podrán compartir el estado de inferencia y usar adaptadores propios. El historial y las reglas musicales pertenecen a Music Lab.

## Verificación

Desde esta carpeta, `npm run build` y `npm test` funcionan sin servidor. Con la app iniciada y Edge instalado, `npm run smoke` usa un perfil efímero. Para autorizar las regresiones que crean GP5 nuevos, activá `$env:STUDIO_EXPORT_TEST='1'` en la terminal de pruebas antes de ejecutar test y smoke. La primera compara First Contact byte por byte y la segunda prueba una edición en Drop D. Desactivá la variable al terminar.

[Plan maestro](../../ROADMAP.md#duodecim-studio) · [Evidencia](../../docs/progress/2026-12-20-studio.md)
