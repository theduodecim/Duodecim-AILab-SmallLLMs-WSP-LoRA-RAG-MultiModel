# OpenDots Desktop · Fase 2 · 27 de diciembre de 2026

La rama feat/opendots-desktop continúa en su árbol de trabajo independiente. Esta fase añade el supervisor Windows, la comprobación de identidad, el arranque de producción y la configuración temporal de modelo. [Guía](../../apps/opendots-desktop/README.md) · [Arquitectura](../../apps/opendots-desktop/ARCHITECTURE.md)

## Entorno de prueba

Se preparó una copia aislada del código versionado de OpenDots en 2f2884d con las dependencias locales ya instaladas, .env sintética, puerto 56743 y una SQLite nueva. Se limpiaron las credenciales de integración heredadas del proceso de prueba. Se usaron Node 24.24.0 y npm 11.21.3 de fnm. La copia pasó npm run build y npm start bajo el supervisor. La API local devolvió cero conversaciones, cero tareas y CopilotKit Intelligence sin configurar. El servidor personal y los modelos del laboratorio quedaron fuera del ensayo.

## Resultados

| Comprobación | Resultado observado |
|---|---|
| Pruebas estándar | npm test pasó doce pruebas Rust y dos de Node. Incluye sockets y procesos Windows reales con datos sintéticos. |
| Producción aislada | npm run build produjo dist y el supervisor confirmó npm start por PID, Job Object y coincidencia de la interfaz. |
| Puerto ocupado e instancia existente | Un ocupante ajeno se informó como conflicto. Un OpenDots aislado iniciado externamente con ruta absoluta se reconoció y siguió respondiendo cuando se solicitó Detener al supervisor. |
| Doble arranque | El supervisor rechazó una segunda solicitud mientras estaba ocupado. Un segundo ejecutable con el mismo AppData de prueba salió con código 0 y el primero siguió abierto. |
| Timeout y recuperación | Hubo rechazo con tiempo de arranque reducido en el entorno aislado. La prueba sintética también cubrió un fallo de compilación con dist parcial, una salida de npm y el arranque posterior. |
| Cierre normal | Se cerró la ventana Tauri mientras servía la copia de OpenDots. El registro confirmó salida tras Ctrl+C. Salieron ambos procesos y el puerto se liberó. |
| Cierre forzado | Al terminar el lanzador de prueba, Windows cerró el proceso servidor y dejó libre el puerto. Otra prueba comprobó también la salida de un descendiente. |
| Persistencia gráfica | Cerrada la primera ventana, la reapertura con el mismo AppData aislado recuperó la instalación guardada. Esto completa la verificación pendiente de Fase 1. |
| Modelo y .env | Una sonda de prueba del proceso real comprobó las tres variables inyectadas mediante booleanos. El fixture verificó la vuelta a los valores originales. Los SHA-256 de .env personal y sintética coincidieron con sus valores iniciales. |
| Ejecutable | La compilación offline de Tauri produjo un ejecutable 0.1.0 para Windows x64. |

La primera versión de la prueba de instancia externa retuvo un descendiente del fixture al cerrar su entrada. El fixture se cambió para no crear ese descendiente y para cerrar el servidor al recibir EOF. La repetición pasó. La prueba de cierre forzado conserva el caso con descendientes.

## Reproducción

Ejecutá npm test y la compilación con el kit existente descrito en la guía. Para el ensayo upstream, prepará una copia aislada del código y de las dependencias ya instaladas. Usá una .env con los valores de prueba OPENAI_MODEL=synthetic-original-model, DO_NOT_TRACK=1, DATABASE_PATH=data/opendots.sqlite y un puerto local dedicado. Quitá del proceso de prueba las credenciales y los ajustes de servidor heredados.

~~~powershell
$env:OPENDOTS_ISOLATED_ROOT = '<ruta de la copia aislada con dependencias>'
node scripts/toolchain.mjs cargo test --locked supervisor::tests::upstream_production_on_isolated_sqlite -- --ignored --nocapture
~~~

La observación adicional de las variables se hizo con un preload de Node en ese ensayo, limitado al archivo de entrada del servidor aislado. Marcó únicamente si coincidían los tres valores sintéticos y no formó parte del lanzador.

## Limitaciones

El supervisor admite el script de producción de la revisión probada. Una instancia externa con entrada relativa o identidad incompleta se informa como conflicto. Los perfiles persistentes, la integración de la interfaz original y las pruebas del gateway siguen en sus fases respectivas.
