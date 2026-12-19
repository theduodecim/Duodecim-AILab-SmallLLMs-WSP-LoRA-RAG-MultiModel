# Reproducir el piloto local

## Evaluación internacional

Esta etapa se ejecuta independientemente del piloto NG1. [Informe](../docs/progress/2026-12-19-international.md) · [Panel](index.html#international-J). Conservar el directorio `international/` junto a `index.html` para ver las comparaciones sin conexión.

Desde la raíz del proyecto, usar el entorno Windows preparado. Los comandos de verificación no cargan modelos ni consultan la red.

| Comando | Efecto |
|---|---|
| `npm run public:status` | Muestra cuántas respuestas o vectores locales hay y si existe el resumen de cada tarea. |
| `npm run public:verify` | Verifica los resúmenes compartidos, hashes de referencia, tamaños y comparaciones pareadas sin necesitar las salidas locales. |
| `npm run public:verify -- --local` | También comprueba los hashes de respuestas, protocolos y vectores de este equipo. |
| `npm run public:test` | Pruebas de extracción, emparejamiento, rangos con empates y reanudación. Con los datos presentes también revisa solapamiento exacto. |
| `npm run public:dashboard` | Regenera el CSV y el JS de datos y prueba el panel en Chromium local aislado. Para otra instalación, configurar `CHROME` con la ruta al ejecutable. |

**Continuación de una ejecución interrumpida.** Primero comprobar el estado y que no haya otro controlador activo. Con la GPU libre, `npm run public:resume` recorre IFEval, SICK-R y GSM8K en orden. Se puede indicar una prueba con `npm run public:resume -- --tasks gsm8k`. Conserva los resúmenes existentes y completa solo casos pendientes en las tareas sin resumen. No usar los comandos históricos de entrenamiento para esta etapa.

Entradas y dependencias del evaluador de Google están en `benchmarks/international/`. Si faltan, `npm run public:prepare` recupera únicamente los archivos fijados y las dependencias aisladas de IFEval. Comprueba SHA-256 de los datos y del código externo. No descarga modelos ni reemplaza llama.cpp. La comprobación de las dependencias se hace por versión. El servidor requiere los GGUF, DLL y ejecutable de NG1.

**Checkpoints.** En `benchmarks/international/<tarea>/<modelo>/`, `protocol.json` fija la configuración. Cada línea de `responses.jsonl` identifica un caso completado por ID y huella del prompt. El orden de llegada puede variar. SICK-R guarda registros de 4.096 bytes en `vectors.f32`, un vector float32 por texto en orden de primera aparición. Los tiempos están en `session-*.json`. Si una interrupción deja una línea o registro incompleto, conservar una copia y comprobar el último registro antes de continuar. Ante un cambio de hashes o configuración, el controlador rechaza mezclar resultados.

**Réplica independiente.** Para generar una nueva corrida autorizada usar un directorio de trabajo separado sin checkpoints locales, copiar allí los artefactos verificados y conservar los resúmenes de referencia. Con los datos preparados, el comando explícito `.\.venv\Scripts\python.exe next_lab/international/run_public.py ifeval sickr gsm8k` inicia los tres bancos. En esa copia, puntuar con `score.py ifeval gsm8k`, `similarity.py`, `uncertainty.py` y `dashboard.py` desde el mismo entorno y directorio de scripts. Las réplicas pueden diferir por concurrencia y aritmética en GPU. No borrar resúmenes para forzar una corrida.

## Archivos publicados y locales

| Disponible en GitHub | Qué permite comprobar |
|---|---|
| [Diseño](design.md), [baterías](suites/), [datos sintéticos](data/) y [selección](locked.json) | Criterios, respuestas del profesor, rechazos y separación entre entrenamiento y validación |
| [Resultados](results/), [registro de ejecución](results/events.jsonl), [comparación](evolution.csv) y [panel HTML](index.html) | Revisar los diez modelos sin cargarlos. Para interactuar con el panel, abrir el HTML localmente |
| [SHA-256](hashes.json) y [verificador](verify.py) | Identificar diez GGUF y cuatro adaptadores. La verificación completa requiere los archivos locales |
| [Clase](documents/ejemplo/) y [reunión](documents/reunion/) | Contrastar la selección de citas con las salidas Markdown, PDF y JSON |

Se conservaron en el equipo los GGUF de `models/`, los pesos nativos y fusionados, los intermedios F16, los adaptadores y sus configuraciones, `.venv/`, los ejecutables de `engines/`, la instalación de Strata y los recursos de `benchmarks/session4/`. También quedaron locales los registros brutos del motor, las cachés, las copias de seguridad y los bundles de Git. Para consultar los resultados publicados basta con el repositorio.

## Iniciar el servidor sin entrenar

Desde la raíz del proyecto en PowerShell, con el entorno, el motor y el GGUF correspondiente ya preparados, [launch.py](launch.py) verifica los hashes del modelo y del servidor. Con `--check` termina después de verificarlos.

```powershell
.\.venv\Scripts\python.exe next_lab/launch.py --check
.\.venv\Scripts\python.exe next_lab/launch.py --port 8091
```

La selección predeterminada es Hybrid. Agregar `--variant v10` a ambos comandos para usar la referencia general. El servidor escucha en `127.0.0.1`, con contexto de 4.096 tokens y una sola solicitud en paralelo. Cerrar con `Ctrl+C` antes de cambiar de modelo.

Para consultar Hybrid desde otra consola, con el servidor listo, usar la ruta de chat local.

```powershell
$body = @{
    model = 'DuodecimModel-Next-Hybrid.gguf'
    messages = @(@{ role = 'user'; content = 'Explicá en dos frases qué hace un compilador.' })
    temperature = 0
    seed = 42
    cache_prompt = $false
    max_tokens = 256
    stream = $false
} | ConvertTo-Json -Depth 5
$response = Invoke-RestMethod -Method Post -Uri 'http://127.0.0.1:8091/v1/chat/completions' -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))
$response.choices[0].message.content
```

Para V10, cambiar también `model` por `Duodecim-LFM-350M-WSP-v10.gguf`. Esta consulta ilustra el uso del cliente. Las mediciones de latencia se tomaron en [modo streaming](measure.py).

## Producir notas con el servidor activo

En una segunda consola, usar el intérprete con las dependencias PDF disponibles y elegir un directorio de salida nuevo. Ajustar la ruta del intérprete al entorno local.

```powershell
$pdfPython = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
& $pdfPython next_lab/documents/pipeline.py next_lab/documents/clase.txt --port 8091 --out benchmarks/next/mis-notas
```

Admite texto plano, Markdown con títulos y código delimitado, JSON, transcripciones, PDF con capa de texto y entrada estándar mediante un guion. No incluye OCR. Las etiquetas Objetivo, Concepto, Resumen, Decisión, Tarea, Próximo paso, Ejemplo, Código y Nota mejoran la organización. Para tareas se usa el nombre seguido de una barra vertical y la acción. La prosa sin etiqueta se conserva como contexto. En JSON se aceptan tareas con responsable y accion. El documento queda limitado a 60.000 caracteres, 300 unidades y 100 páginas de entrada.

Se divide por unidades en grupos de hasta diez y se vuelven a agrupar las citas seleccionadas. El modelo elige identificadores de la fuente con esquema restringido. Las frases, los responsables y las cifras provienen del texto original. La presentación, el ejercicio sugerido y sus notas son deterministas. El texto marcado como dudoso queda para revisión. El detector léxico no resuelve contradicciones arbitrarias. El resumen corto puede omitir hechos. El registro detallado y las referencias permiten comprobarlos. El PDF se vuelve a leer para verificar textos. Por defecto se rechaza una selección inválida. La opción --fallback habilita y registra un respaldo extractivo y --extractive permite utilizar solo reglas. Ninguna de estas ayudas suma puntos al modelo.

## Reproducción completa del piloto

La siguiente secuencia histórica incluye entrenamiento, conversión y evaluaciones si faltan productos intermedios. Requiere el checkpoint nativo local, los convertidores preparados y los entornos del proyecto. Los lotes publicados permiten reutilizar las respuestas del profesor. Para inferencia alcanza con el [servidor local](#iniciar-el-servidor-sin-entrenar).

```powershell
$vp = Join-Path $PWD '.venv\Scripts\python.exe'
$pdfPython = Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
$env:HF_HUB_OFFLINE = '1'
$env:HF_HUB_DISABLE_TELEMETRY = '1'
$env:PYTHONDONTWRITEBYTECODE = '1'
$env:CUDA_CACHE_PATH = Join-Path $PWD 'benchmarks\cuda-cache'
$env:TMP = Join-Path $PWD 'benchmarks\next'
$env:TEMP = $env:TMP
& $vp next_lab/suites/check.py
& $pdfPython next_lab/documents/check_pipeline.py
& $vp next_lab/pilot.py
& $vp -u next_lab/run.py
& $vp -u next_lab/finish.py $pdfPython
& $vp next_lab/analyze.py
& $vp next_lab/quantization.py Mixed Curriculum v1
& $vp next_lab/long_doc.py $pdfPython
& $vp next_lab/copy_test.py
& $pdfPython next_lab/documents/replay.py
& $vp next_lab/report.py
& $vp next_lab/verify.py
```

Los archivos originales de la primera portada se conservan en documents/demo_Hybrid. El script replay.py usa el mismo JSON validado para incorporar las decisiones en documents/ejemplo. La prueba larga se guarda en benchmarks/next/long-notes.

El controlador serial reconoce resultados ya presentes y comprueba identidades antes de usarlos. Si se interrumpe una conversión, revisar el registro y conservar el archivo parcial. No se debe reutilizar una carpeta de entrenamiento incompleta para un ensayo distinto. Los adaptadores quedan en benchmarks/next/Mixed y benchmarks/next/Curriculum, subdirectorios step-11 y step-23. Cada uno contiene adapter_config.json y adapter_model.safetensors. No incluyen el estado del optimizador. Para otro ensayo usar un directorio nuevo, otro identificador y nuevos casos finales. La pérdida de validación del piloto no justifica escalar automáticamente.

## Secuencia ejecutada

1. Se midieron control, v10, native y v1 con measure.py. Se fijaron los casos y el diseño antes de entrenar.
2. Se probó strata_local.py. Este lanzador usa la instalación local, crea una copia de trabajo del perfil y deja un registro de errores en benchmarks/next. Si el servidor HTTP funciona, pilot.py api puede generar lotes en un directorio de datos nuevo. Para liberar el servidor propio se usa la señal benchmarks/next/release-teacher. No se interrumpe una instancia ajena.
3. Se ejecutó native_teacher.py por el fallo HTTP. Lee el pack instalado mediante el tokenizer de Strata. El límite del proceso es 1.350 s. Los lotes completos se conservan y no se vuelven a generar. Los originales de esta sesión están incluidos para que repetir la validación y el entrenamiento no requiera volver a cargar Qwen4.
4. Se ejecutó space.py native WSP 1, y luego run.py. Los subprocesos se registran en benchmarks/next/events.jsonl. Las decisiones están en design.md y locked.json. El script de entrenamiento necesita la verificación nativa y el binario de cuantización anterior.
5. finish.py genera el ejemplo, mide los casos profesionales, el corpus local, la configuración de llama-bench y la repetición del candidato. Los datos nuevos se consultan en results y el informe se regenera con report.py.
