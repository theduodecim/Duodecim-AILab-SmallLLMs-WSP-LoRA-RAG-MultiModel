# Reproducir el piloto local

Ejecutar desde la raíz del proyecto, con PowerShell. Los scripts se limitan a loopback y archivos del proyecto. Se necesita la instantánea nativa local, el entorno del proyecto y el convertidor ya preparado en benchmarks/session4. No se instalan paquetes. Para repetir fuera de este equipo hay que proporcionar esos recursos por separado. La carpeta models y los checkpoints grandes están excluidos de Git.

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

## Servir el modelo y producir notas

```powershell
& $vp next_lab/launch.py --check
& $vp next_lab/launch.py --port 8091
```

Por defecto se utiliza el candidato experimental congelado. Con --variant v10 se inicia la referencia. En otra consola, una vez definido $pdfPython como arriba, elegir un directorio que no exista.

```powershell
& $pdfPython next_lab/documents/pipeline.py next_lab/documents/clase.txt --port 8091 --out benchmarks/next/mis-notas
```

Admite texto plano, Markdown con títulos y código delimitado, JSON, transcripciones, PDF con capa de texto y entrada estándar mediante un guion. No incluye OCR. Las etiquetas Objetivo, Concepto, Resumen, Decisión, Tarea, Próximo paso, Ejemplo, Código y Nota mejoran la organización. Para tareas se usa el nombre seguido de una barra vertical y la acción. La prosa sin etiqueta se conserva como contexto. En JSON se aceptan tareas con responsable y accion. El documento queda limitado a 60.000 caracteres, 300 unidades y 100 páginas de entrada.

Se divide por unidades en grupos de hasta diez y se vuelven a agrupar las citas seleccionadas. El modelo elige identificadores de la fuente con esquema restringido. Las frases, los responsables y las cifras provienen del texto original. La presentación, el ejercicio sugerido y sus notas son deterministas. El texto marcado como dudoso queda para revisión. El detector léxico no resuelve contradicciones arbitrarias. El resumen corto puede omitir hechos. El registro detallado y las referencias permiten comprobarlos. El PDF se vuelve a leer para verificar textos. Por defecto se rechaza una selección inválida. La opción --fallback habilita y registra un respaldo extractivo y --extractive permite utilizar solo reglas. Ninguna de estas ayudas suma puntos al modelo.

