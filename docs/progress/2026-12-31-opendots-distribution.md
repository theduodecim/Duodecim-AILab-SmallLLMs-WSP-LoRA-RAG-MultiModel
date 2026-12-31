# OpenDots Desktop · fase 1 de distribución · 31 de diciembre de 2026

Base remota verificada en `main` y `feat/opendots-desktop` en `f65d8c39087a0cfbbbb95f803fdb163bae350827`. La revisión cubre los archivos de GitHub. Falta comparar la copia local más reciente.

## Qué contiene la Preview

- El [manifiesto de Tauri 2](../../apps/opendots-desktop/src-tauri/tauri.conf.json) incluye el parche sobre OpenDots `2f2884d` y cinco módulos Python del gateway. El instalador NSIS por usuario usa el bootstrapper de WebView2 con conexión a Internet cuando falta WebView2.
- El supervisor Rust usa el Node seleccionado con su npm para iniciar una instalación externa. El repositorio carece del proyecto completo de OpenDots, su manifiesto y lockfile de producción, cliente y servidor compilados, dependencias instaladas y Node para Windows. Los manifiestos de la raíz y de Studio pertenecen a otros proyectos.
- [Hybrid + Laya](../../apps/opendots-desktop/src-tauri/src/services.rs) usa dos entornos Python, llama-server, el GGUF Hybrid y el checkpoint de Laya externos. Existen `next_lab/launch.py` y `apps/duodecim-agent-lab/requirements.txt`. El NSIS actual no instala esos entornos.
- El SQLite de hilos usa una ruta de AppData derivada de la instalación elegida. Cambiar esa ruta puede hacer que se abra otra base. El hook de desinstalación conserva los datos. Falta verificar una actualización real con la futura ubicación del backend y la base principal.

## Comprobaciones desde `apps/opendots-desktop` con Node 24

| Comando | Alcance |
|---|---|
| `npm run check:preview` | Exige los seis recursos previstos en sus destinos exactos y archivos no vacíos. |
| `npm run check:standalone` | Añade una comprobación local de estructura. Sale con error si faltan recursos. No descarga, ejecuta ni empaqueta el contenido. |

El segundo comando propone un directorio de inspección ignorado por Git, `.local/standalone/`. Todavía no se usa para arrancar Desktop. Bajo `opendots/` espera `package.json`, `package-lock.json`, dependencias directas en `node_modules/`, `dist/client/index.html` y los módulos `index.js`, `sqlite-agent-runner.js` y `local-database.js` en `dist/server/server/`. Bajo `runtime/` espera `node.exe` con encabezado PE x64 y el manifiesto y CLI de npm en `node_modules/npm/`.

La revisión rechaza enlaces y nombres habituales de datos privados o pesos. No garantiza la ausencia de secretos, la procedencia o versión de Node, la integridad de las dependencias transitivas ni la ejecución del gateway. Se debe confirmar el formato del lockfile al sincronizar la fuente autorizada.

## Evidencia y límites

En Linux con Node 24.22.3 pasaron 7 pruebas de Node, incluidas 3 de recursos con datos sintéticos. Pasó `check:preview`. En la copia limpia `check:standalone` devolvió 1 por los recursos ausentes.

El [flujo de Windows x64](../../.github/workflows/opendots-preview.yml) usa el CLI de Tauri fijado por Studio y el lockfile de Cargo. Ejecuta `npm test` y compila exclusivamente la Preview. Si todo pasa, conserva el NSIS y su SHA-256 como artefacto de Actions durante siete días. Consultar la ejecución asociada al PR para los resultados de Windows. Quedan fuera la prueba ignorada con OpenDots real, la instalación, la actualización y la publicación.
