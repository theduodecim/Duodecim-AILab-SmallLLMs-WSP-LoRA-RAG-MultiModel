# DuodecimModel · evaluación internacional del 19 de diciembre de 2026

[Panel A–L](../../next_lab/index.html#international-J) · [CSV por protocolo](../../next_lab/international/results/comparison.csv) · [Resultados](../../next_lab/international/results/) · [Cómo reanudar](../../next_lab/RESUME.md#evaluación-internacional) · [Atlas](../architecture/index.html)

**Decisión.** WSP V10 sigue como referencia general congelada. Next Hybrid sigue como candidato experimental. Los tres GGUF se comparan directamente entre sí. No hay puesto general defendible para DuodecimModel en ≤500 M ni en ≤1.000 M. Los resultados externos provienen de cohortes distintas. El panel solo asigna puestos dentro de una misma tabla fuente y métrica, con empates y sin imputar ceros.

## J · Resultados públicos obtenidos en local

| Prueba y unidad | Original | WSP V10 | Next Hybrid |
|---|---:|---:|---:|
| IFEval por prompt, estricto | 376/541 · 69,50 % | 369/541 · 68,21 % | 379/541 · 70,06 % |
| IFEval por prompt, flexible | 390/541 · 72,09 % | 388/541 · 71,72 % | 393/541 · 72,64 % |
| IFEval por instrucción, estricto | 654/834 · 78,42 % | 646/834 · 77,46 % | 656/834 · 78,66 % |
| IFEval por instrucción, flexible | 672/834 · 80,58 % | 670/834 · 80,34 % | 672/834 · 80,58 % |
| SICK-R, 9.927 pares, ρ de Spearman | 0,53582 | 0,53496 | 0,53844 |
| GSM8K estricto | 8/1.319 · 0,61 % | 8/1.319 · 0,61 % | 15/1.319 · 1,14 % |
| GSM8K flexible, diagnóstico | 283/1.319 · 21,46 % | 270/1.319 · 20,47 % | 256/1.319 · 19,41 % |
| GSM8K, marcador y número detectados | 63/1.319 · 4,78 % | 84/1.319 · 6,37 % | 257/1.319 · 19,48 % |

| Cambio frente al Original | Gana / pierde | Diferencia | Cambio relativo | IC exploratorio 95 % del cambio | p bilateral |
|---|---:|---:|---:|---:|---:|
| V10 · IFEval, prompt estricto | 17 / 24 | −1,29 pp | −1,86 % | −3,51 a +0,92 pp | 0,349 |
| Hybrid · IFEval, prompt estricto | 23 / 20 | +0,55 pp | +0,80 % | −1,66 a +2,96 pp | 0,761 |
| V10 · SICK-R | — | −0,00086 ρ | −0,16 % | −0,00165 a −0,00030 | — |
| Hybrid · SICK-R | — | +0,00262 ρ | +0,49 % | +0,00136 a +0,00347 | — |
| V10 · GSM8K estricto | 7 / 7 | 0,00 pp | 0,00 % | −0,61 a +0,53 pp | 1,000 |
| Hybrid · GSM8K estricto | 15 / 8 | +0,53 pp | +87,50 % | −0,23 a +1,21 pp | 0,210 |
| V10 · GSM8K flexible | 76 / 89 | −0,99 pp | −4,59 % | −2,96 a +0,83 pp | 0,350 |
| Hybrid · GSM8K flexible | 89 / 116 | −2,05 pp | −9,54 % | −4,09 a +0,08 pp | 0,069 |

Se calculó cada diferencia antes de redondear. Un punto porcentual (pp) es una unidad de diferencia entre porcentajes. El cambio relativo divide esa diferencia por el resultado del control. Para correlaciones se prioriza Δρ. Su cociente relativo solo describe la escala numérica. Los porcentajes locales no se restan de los publicados por otros laboratorios.

**Incertidumbre.** [McNemar exacta bilateral](../../next_lab/international/score_public.py) por pregunta con las parejas discordantes. [Bootstrap pareado](../../next_lab/international/uncertainty.py) de percentiles, 2.000 remuestreos, semilla 42, [intervalos completos](../../next_lab/international/results/intervals.json). En SICK-R se remuestrean componentes conexas del grafo de frases idénticas y se recalcula ρ en cada réplica. Hay 613 componentes, la mayor reúne 1.875 pares. Esta desigualdad y las paráfrasis entre componentes limitan la interpretación. Los intervalos describen variación de los casos con una corrida fija. No capturan variación de semilla, precisión o motor. Análisis exploratorio posterior, sin corrección por pruebas múltiples.

## Configuración y trazabilidad

Punto de partida verificado en Git y contra el remoto, `main` y `origin/main` en `3d8c7e0`, sin diferencias. La tabla histórica se recuperó del texto de la solicitud. No se encontró un segundo adjunto. La [bitácora NG1](2026-12-19-next-generation.md) y el [cierre SMTR](2026-12-19-smtr-lab.md) conservan los protocolos anteriores.

- Se verificaron los 30 GGUF disponibles contra [el inventario WSP](../../lora_lab/results/integrity.json) y [los hashes NG1](../../next_lab/hashes.json), con Original y V10 presentes en ambas listas. El verificador NG1 comprobó también cuatro adaptadores y los resultados almacenados. Se preservaron todos los pesos.
- Cada modelo principal tiene 354.483.968 parámetros. El [Original publicado](https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/blob/main/LFM2.5-350M-Q4_K_M.gguf) y V10 miden 229.312.224 bytes. Hybrid mide 229.314.592. El tamaño de archivo medido corrige los 226.925.568 bytes citados en la bitácora SMTR. No se modifica esa evidencia histórica.
- Windows 11 Home, Intel Core i7-4790K, 17.033.981.952 bytes de RAM física, GTX 1660 Ti de 6.144 MiB, controlador 621.24. Python 3.12.10 del entorno existente, llama.cpp CUDA b12977 (`1579b0254`), GGUF Q4_K_M, Flash Attention y 99 capas solicitadas para descarga a GPU. Un servidor por vez en 127.0.0.1, orden Original → V10 → Hybrid por prueba. Sin red externa durante la inferencia, agentes, RAG, gramáticas, correctores ni herramientas.
- [Controlador](../../next_lab/international/run_public.py) y [entradas fijadas](../../next_lab/international/prepare.py). Solicitud de usuario sin sistema, greedy, temperatura 0, semilla 42, 1.024 tokens de salida máximos, ocho slots y caché de prompt deshabilitada. La plantilla Jinja incrustada en Hybrid difiere de las de Original y V10. Se impuso la del Original a los tres y se verificó la primera renderización y la secuencia de longitudes de entrada. El orden de lotes concurrentes puede causar diferencias numéricas incluso con generación greedy.
- Los JSON de cada prueba registran los SHA-256 completos del GGUF, servidor, datos, plantilla cuando corresponde y salidas originales, además de configuración, sesiones, tiempos y lecturas globales de VRAM. Las secuencias de 0/1 siguen el orden del dataset, no el de finalización de los pedidos. Las respuestas textuales, logs, entradas y vectores quedan locales en `benchmarks/international/`, excluidos de Git. Los cambios evalúan el artefacto desplegado, incluida la reconversión de Hybrid. Aislar cada intervención de entrenamiento requeriría otros controles.

| Tiempo de las sesiones de inferencia | Original | V10 | Hybrid | VRAM global al cargar |
|---|---:|---:|---:|---:|
| IFEval | 184,9 s | 172,7 s | 160,8 s | 2.108–2.240 MiB |
| SICK-R | ≈123,1 s | 80,7 s | 69,3 s | 1.295–1.426 MiB |
| GSM8K | 609,0 s | 599,5 s | 586,6 s | 1.620–1.940 MiB |

Las sesiones incluyen el arranque de servidor y excluyen la puntuación posterior. Los 50,9 s del primer tramo de SICK-R se reconstruyeron hasta la última escritura antes de reanudar. La memoria es una instantánea de la GPU completa, no la reserva exclusiva del modelo.

Se conservaron 5.580 respuestas de generación y 18.231 vectores. Las tres carpetas de evaluación con sus logs ocuparon unos 92 MB, más 32 MB entre entradas y paquetes aislados, sin los modelos. Los 1.623 registros de IFEval ya estaban completos tras la interrupción y no se repitieron. Se validaron hashes, recuentos, IDs, configuraciones, puntuaciones por caso y comparaciones pareadas. El panel pasó pruebas en Chromium a 390 y 1.280 píxeles.

### E · Seguimiento de instrucciones

[IFEval de Google Research](https://github.com/google-research/google-research/tree/49a903f099d140bc4793760b115ded6cc2845e2b/instruction_following_eval) · [Resultados locales](../../next_lab/international/results/ifeval.json). Datos del repositorio bajo [CC BY 4.0 y código Apache 2.0](https://github.com/google-research/google-research#license). Se usó el JSONL completo en inglés con las consignas originales, sin ejemplos y contexto 2.048 por slot. Se aplicaron sin cambios los dos comprobadores de Google. El modo flexible prueba variantes de bordes de texto y asteriscos. Cada prompt exige cumplir todas sus instrucciones. La métrica por instrucción pondera más los prompts con varias.

El límite de salida se alcanzó 41, 35 y 34 veces respectivamente. Esas respuestas se conservaron y se puntuaron como llegaron. En el caso 3112, las tres salidas provocaron una excepción de detección de idioma. La regla oficial la acepta. Quitar ese acierto en los tres restaría 1/541 a cada tasa estricta y mantendría las diferencias.

Las restricciones combinadas fueron débiles (22, 18 y 21 de 65 instrucciones estrictas). El formato detectable alcanzó 142, 143 y 141 de 157. Es una lectura descriptiva por familia. Ningún cambio en aciertos estrictos por prompt frente al Original es concluyente. La mejora histórica en JSON no implica una ventaja general en IFEval.

### H · Embeddings

[SICK-R de Marelli et al.](https://aclanthology.org/L14-1314/) · [Revisión MTEB](https://huggingface.co/datasets/mteb/sickr-sts/tree/20a6d6f312dd54037fe07a32d58e5e168867909d) · [Definición de tarea](https://github.com/embeddings-benchmark/mteb/blob/4a78fba127edcde70285b79b9151314ceb3ef3f0/mteb/tasks/sts/eng/sickr_sts.py) · [Resultados](../../next_lab/international/results/sickr.json). CC BY-NC-SA 3.0. Se tomó el split test íntegro de esa revisión, distinto de otras particiones históricas de SICK. Los 9.927 pares contienen 6.077 frases distintas. No se distribuyen textos ni vectores.

La [implementación local](../../next_lab/international/similarity.py) utiliza texto plano, un slot, contexto 4.096, batch y microbatch 512, pooling medio y 1.024 dimensiones. Cada frase se codificó una vez por modelo. Se comprobó la dimensión, finitud y norma positiva. Se normalizó L2 en float32 y se comparó el coseno con la similitud humana por Spearman con rangos medios para empates. El reuso de conexión HTTP se activó después de los primeros 405 vectores del Original, conservados sin repetir. Los tiempos de esta etapa no permiten comparar eficiencia de los tres modelos.

Hybrid mejora ligeramente la correlación y V10 retrocede. Como contexto externo, [Snowflake Arctic Embed S](https://huggingface.co/Snowflake/snowflake-arctic-embed-s/blob/e596f507467533e48a2e17c007f0e1dacc837b33/README.md) y [M](https://huggingface.co/Snowflake/snowflake-arctic-embed-m/blob/fc74610d18462d218e312aa986ec5c8a75a98152/README.md) declaran 0,6966 y 0,6912 en la misma revisión y métrica. Ambos resultados publicados superan el valor observado de Hybrid. No se reprodujeron sus codificadores localmente. No es un agregado MTEB, una prueba bilingüe ni evidencia de calidad de búsqueda o enrutamiento.

### C · Matemática

[GSM8K de OpenAI](https://github.com/openai/grade-school-math/tree/3101c7d5072418e28b9008a6636bde82a006892c) bajo [MIT](https://github.com/openai/grade-school-math/blob/3101c7d5072418e28b9008a6636bde82a006892c/LICENSE). [Implementación local](../../next_lab/international/gsm.py) inspirada en [lm-eval 0.4.13, tarea 3.0](https://github.com/EleutherAI/lm-evaluation-harness/blob/ddd67220430a2470529f25fd5c05a576ca1057a0/lm_eval/tasks/gsm8k/gsm8k.yaml). Los cinco ejemplos completos de train se seleccionaron una sola vez con semilla 1234, índices desde cero 6374, 3610, 957, 61 y 742. Se mantuvieron en ese orden para cada pregunta, dentro de un único mensaje de usuario con líneas Question y Answer. No se modificaron los pesos. El contexto se amplió a 4.096 por slot para que los ejemplos y las preguntas largas admitieran 1.024 tokens de salida sin truncar entradas.

Se detiene en la siguiente pregunta o en los terminadores de la plantilla. Acierto estricto por coincidencia del primer número tras `#### ` con la solución, ignorando separadores de miles y punto final. La extracción flexible del último número es un diagnóstico independiente. Un marcador bien formado puede contener un valor incorrecto. No se usó calculadora. No equivale al protocolo de razonamiento sin ejemplos de Meta ni reproduce el arnés BF16 de Sphota.

**[Resultado completo](../../next_lab/international/results/gsm8k.json).** El prompt más largo ocupó 1.061 tokens. Las 3.957 generaciones finalizaron por parada, sin agotar la salida. El patrón exigido apareció 63 veces en el Original, 84 en V10 y 257 en Hybrid. La cadena literal `\boxed{` apareció en 1.080, 821 y 259 respuestas respectivamente. El cambio de formato es sustancial. La ventaja estricta de Hybrid son siete aciertos netos sobre 1.319, con una base de solo ocho. En el diagnóstico flexible pierde 27 netos. Ninguna de las diferencias de acierto establece una mejora matemática. La heurística del último número también puede aceptar resultados incidentales.

## A y B · Posicionamiento general

### OlmoBaseEval de Ai2

[Tablas 12, 16 y 17 de Olmicro](https://allenai.org/papers/olmicro#page=42) · [Arnés oficial](https://github.com/allenai/olmicro/blob/main/docs/evaluation.md) · [Artefactos de evaluación](https://huggingface.co/buckets/allenai/olmicro-evaluations). Cohorte de modelos **base** de la tabla 16, filtrada por tamaño publicado. Las nueve puntuaciones históricas se confirman. Se omitía Qwen2.5-0.5B (494 M) y Olmicro 450M figura con 454 M. LFM2.5-350M-Base, revisión `9960764e30`, es distinto de la [línea instruct cuantizada](https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF).

| Corte | Primer puesto de la cohorte | Puesto de LFM2.5-350M-Base | Original GGUF / V10 / Hybrid |
|---|---|---|---|
| ≤500 M | Qwen2.5-0.5B · 39,1 | 5.º de 10 · 30,5 | Fuera de protocolo |
| ≤1.000 M | Falcon-H1 0.5B · 48,5 | 9.º de 15 · 30,5 | Fuera de protocolo |

Cada área aporta el 20 %. Se conserva la media publicada antes del redondeo de sus componentes. La ficha base de LFM da 46,9 / 48,6 / 37,0 / 14,0 / 5,8. Las 35 pruebas se agrupan así según la [tabla 17](https://allenai.org/papers/olmicro#page=43).

| Área | Contenido |
|---|---|
| Opción múltiple STEM | ARC, MMLU STEM, MedMCQA, MedQA, SciQ |
| Otras de opción múltiple | MMLU Humanities, Social Sciences y Other, CommonsenseQA, PIQA, SocialIQA y versiones de opción múltiple de CoQA, DROP, Jeopardy, Natural Questions y SQuAD |
| QA generativa | HellaSwag, WinoGrande, LAMBADA, Basic Skills, CoQA, DROP, Jeopardy, Natural Questions y SQuAD |
| Matemática | GSM8K, GSM Symbolic y MATH |
| Código | BigCodeBench, HumanEval, DeepSeek LeetCode, DS-1000, MBPP, MultiPL-E HumanEval y MultiPL-E MBPP |

Ai2 usa log-verosimilitud en opción múltiple, greedy en QA generativa y pass@1 sobre varias muestras con temperatura y top-p de 0,6 en matemática y código. Sus revisiones corregidas de olmo-eval fijan vLLM 0.19.1 y usan Modal para código. Los artefactos públicos de la base de 350 M indican unos 81 millones de tokens de salida. A 200–300 tok/s secuenciales serían unas 75–113 horas por modelo solo en generación. Es una estimación de escala. No se lanzó esta batería ni se conectó un servicio remoto de evaluación.

### Cohorte instruct de Sphota

En [Sphota, tabla 7.1 y §2.4](https://arxiv.org/html/2612.19228v2#S7.T1), LFM2.5-350M obtiene 47,65 en la media de 16 métricas (2.º de 5 hasta 500 M y 3.º de 7 hasta 1 B). Con seis áreas de igual peso alcanza 39,40 (3.º y 5.º). La primera media cuenta las cuatro métricas de IFEval por separado. Este cambio de ponderación altera el puesto sin cambiar el modelo. El estudio utiliza vLLM, BF16, plantillas propias, greedy, sin thinking, contexto 2.048 y hasta 1.024 tokens. En IFEval estricto por prompt, LFM2.5-350M da 71,7 y Sphota-240M 79,1. En GSM8K estricto de cinco ejemplos dan 8,3 y 43,4. Son referencias externas, sin puesto interpolado para los GGUF. Los resultados locales solo cubren una fracción de las métricas requeridas.

## C a G · Publicaciones y límites de comparación

Las [tablas interactivas](../../next_lab/index.html#international-E) y sus [datos de origen](../../next_lab/international/published.py) conservan valores faltantes, modelos de razonamiento y especialistas por separado. La [ficha de Liquid AI](https://huggingface.co/LiquidAI/LFM2.5-350M#benchmarks) confirma las ocho cifras históricas de la versión instruct.

| GPQA Diamond | MMLU-Pro | IFEval | IFBench | Multi-IF | BFCL v3 | BFCL v4 | CaseReportBench |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 30,64 | 20,01 | 76,96 | 40,69 | 44,92 | 44,11 | 21,86 | 32,45 |

- E, F y G incluyen [LFM2.5-230M](https://huggingface.co/LiquidAI/LFM2.5-230M#benchmarks), LFM2-350M, Granite 4.0 y 4.0 H, Gemma 3 1B IT y los dos modos de Qwen3.5-0.8B. Las fichas no especifican todos los detalles de cada corrida. No se asume que el 76,96 sea el porcentaje de prompts estrictos. [FunctionGemma](https://huggingface.co/google/functiongemma-270m-it#evaluation) informa categorías individuales. Un 61,6 en Simple no se compara con el total BFCL.
- C y D incluyen [MobileLLM-R1 y R1.5](https://huggingface.co/facebook/MobileLLM-R1.5-950M#evaluation) de 140, 359 y 949 M, SmolLM2, Gemma, Qwen2.5 y Qwen3. La cohorte de Meta es de cero ejemplos. LiveCodeBench v6 promedia 16 corridas. R1.5-360M da 52,8 en GSM8K, 63,4 en MATH500 y 8,6 en LiveCodeBench. No se igualaron los presupuestos ni las plantillas entre estudios.
- Los tamaños son millones de parámetros, redondeados y dependientes del artefacto. La tabla base usa la columna de Ai2. En las tablas instruct se contrastaron los metadatos de los repositorios. Por ejemplo, [MiniCPM4-0.5B](https://huggingface.co/api/models/openbmb/MiniCPM4-0.5B) registra 433.873.920, [Gemma 3 1B IT](https://huggingface.co/api/models/google/gemma-3-1b-it) 999.885.952 y [Qwen3.5-0.8B](https://huggingface.co/api/models/Qwen/Qwen3.5-0.8B) 873.438.784 en el checkpoint multimodal frente a 773 M en la comparación base de Ai2. No se descargaron competidores.

## I, K y L · Evidencia interna y del sistema

[Las diez variantes](../../next_lab/evolution.csv) · [WSP V1–V12](../../wsp_lab/evolution.csv) · [WSP V13–V21](../../wsp_lab/s3/ranking.csv) · [Destilación](2026-12-19-next-generation.md) · [Detalle de confianza y concurrencia](2026-12-19-smtr-lab.md).

- En desarrollo HTTP, Original 34/100, V10 42/100 (+8 pp, +23,53 % relativo) e Hybrid 41/100 (+7 pp, +20,59 %). La sesión CLI usó 35 y 43. No se combinaron los controles. En HTTP, matemática permanece en 1/30 y Hybrid pierde un acierto de lógica. El WSP reconvertido logra 43/100 y LoRA V1 16/36 en S3, ambos con regresiones.
- Qwen4-35B-A3B generó respuestas a 80 ejemplos, 68 pasaron la validación y 12 se rechazaron. Hubo dos entrenamientos LoRA NG1 y seis exportaciones. [Repetición](../../next_lab/results/Hybrid-repeat.json) sin diferencias en las 168 salidas de desarrollo. En NG1 final, Hybrid 4/32 frente a V10 1/32 y Original 2/32. Frente a V10, p = 0,25. Los diez modelos fallaron los 12 casos profesionales estrictos.
- En [NG1](../../next_lab/evolution.json), TG256 sintético registra 476,8 / 480,5 / 412,1 tok/s para Original / V10 / Hybrid. En streaming con entrada de 3.709 tokens, la mediana de Hybrid fue 292,9 tok/s con apenas 11 tokens de salida. El panel separa prefill, generación, consumo global de VRAM, tiempo al primer contenido y latencia de ranking. La variación entre pruebas no demuestra aceleración intrínseca.
- En [validación SMTR](../../mcp_lab/results/benchmark-validation-2026-12-19T17-40-42-713Z.json), H corregido supera al léxico I por 19/26 frente a 16/26 (+11,54 pp, +18,75 % relativo, 3 ganancias y 0 pérdidas, p bilateral = 0,25). En desarrollo pierde 1 frente a I. El par histórico F/G tenía cuatro aciertos de diferencia. El [rechazo corregido](../../mcp_lab/results/rejection-fixed-results.json) acepta 17/40, acierta 12/17 y admite 4/14 negativos. La cobertura sube al 42,50 % y la precisión cae al 70,59 %. No se reemplazaron los umbrales del cliente.
- La [prueba de concurrencia](../../mcp_lab/concurrency.mjs) contó 4.500 solicitudes sin errores técnicos en seis configuraciones. El [pico de 137,47 solicitudes/s](../../mcp_lab/results/concurrency-2026-12-19T17-48-15-162Z.json) corresponde al **enrutador F**, con ocho slots y 16 solicitudes concurrentes. Incluye embedding y ranking. No ejecuta herramientas. SMTR v0.3 sigue como MVP, con 27 herramientas descubiertas y seis de lectura autorizadas. La extracción de argumentos, la validación AJV y los permisos provienen del sistema. Las tres alertas moderadas históricas y las rutas locales siguen pendientes. No se modificó MCP.

## Viabilidad y siguientes decisiones

Se priorizaron tres tareas con datos íntegros, evaluación local y sin ejecutores externos. [Control de solapamiento](../../next_lab/international/test_public.py) sin coincidencias de entrada exacta normalizada entre los 60 ejemplos de NG1, 30 de repaso y ocho de validación frente a los prompts de IFEval, las preguntas de GSM8K test y las frases de SICK-R. No descarta paráfrasis ni exposición durante preentrenamiento, instrucción original o entrenamiento del profesor.

Las demás pruebas siguen **pendientes**. Las siguientes reservas orientativas son para los tres modelos en serie. Se toma un intervalo de 0,3–1,5 segundos por consulta breve, hasta 5 para respuestas extensas. Los jueces, licencias pendientes, varios turnos, herramientas y repeticiones pueden dominar el coste. Para una tanda generativa corta, reservar 1–3 GiB de VRAM disponible, 3 GiB de RAM libre y 0,5 GB de disco para datos y logs como punto de partida. No son picos medidos ni garantías para contextos largos. Hay que cerrar esas decisiones antes de ejecutar cada tarea.

| Candidato y revisión consultada | Duración estimada | Condición de comparabilidad o bloqueo |
|---|---|---|
| [IFBench, 300](https://huggingface.co/datasets/allenai/IFBench_test/tree/ed7c12452594b7028b15807b86d3938150b663ae) | 5–23 min | ODC-BY-1.0 y términos de terceros. Fijar comprobadores y reportar por separado prompt e instrucción, estricto y flexible. |
| [Multi-IF, 4.501 diálogos](https://huggingface.co/datasets/facebook/Multi-IF/tree/0ab97ce0b45c7f57772e8ba2ac1616f4b00bd3aa) | 3,4–17 h | CC BY-NC 2.0. Tres turnos en ocho idiomas. Conservar historial y distinguir idioma, turno, conversación e instrucción. |
| [GPQA Diamond](https://huggingface.co/datasets/Idavidrein/gpqa/tree/83022cefff930aea54f654c0b282e74b9eeda5c6) | 3–15 min para 198 preguntas | CC BY 4.0 con acceso condicionado. Fijar barajado de opciones, prompt, razonamiento y extracción. No se solicitó acceso. |
| [MMLU-Pro, 12.032](https://huggingface.co/datasets/TIGER-Lab/MMLU-Pro/tree/b189ec765aa7ed75c8acfea42df31fdae71f97be) | 3–15 h | MIT. Definir ejemplos por área, longitud, extracción de letra y agregación. |
| [MATH500](https://huggingface.co/datasets/HuggingFaceH4/MATH-500/tree/6e4ed1a2a79af7d8630a6b768ec859cb5af4d3be) | 25–125 min | Verificar condiciones de los problemas originales y equivalencia matemática segura. Fijar presupuesto y regla de respuesta final. |
| [LiveCodeBench v6](https://github.com/LiveCodeBench/LiveCodeBench) | 0,9–4,4 h por muestra, 14–71 h para 16 | 1.055 problemas. Precisar fechas, variante lite y derechos de terceros. Requiere aislamiento de ejecución y límites de recursos. No se ejecutó código generado. |
| [BFCL v3](https://github.com/ShishirPatil/gorilla/tree/ea13468e4423454d0c213704fb87cf7cb3990433/berkeley-function-call-leaderboard/bfcl_eval) | 6–30 min para Simple Python | 400 casos de un turno, comparación AST sin ejecutar llamadas. Implementar y validar adaptador de formato LFM. Sería solo un subconjunto de los 4.441 casos. Código Apache 2.0. |
| [BFCL v4](https://gorilla.cs.berkeley.edu/leaderboard.html) | Sin estimación fiable del total | Agentes y servicios de búsqueda externos. No atribuir resultados de SMTR ni del subconjunto v3 a esta versión. |
| [CaseReportBench](https://github.com/cindyzhangxy/CaseReportBench) | 7–35 min si se procesa cada uno de los 138 casos una vez | Extracción clínica en 14 categorías. La licencia de datos CC BY-NC 4.0 del repositorio difiere de la [ficha CC BY 4.0](https://huggingface.co/datasets/cxyzhang/caseReportBench_ClinicalDenseExtraction_Benchmark). Aclarar permisos, ventanas y evaluación antes de usar. |
| [MTEB y MMTEB](https://github.com/embeddings-benchmark/mteb) | Según tarea | Diseñar un adaptador para vectores densos, fijar prefijos, truncado y normalización. STS multilingüe para español e inglés, clasificación de intenciones con MASSIVE y recuperación con nDCG@10. Los clasificadores auxiliares se informan aparte. |
| [ToolRet](https://github.com/mangopy/tool-retrieval-benchmark) | 30–120 min como sondeo de coste del corpus | Unos 44.500 documentos implican unos 182 MB de vectores float32 por modelo antes de consultas e índice. Revisar licencias y longitudes. Medir Recall@k y nDCG sin invocar herramientas. |

**Qué se puede comunicar.** Hay evidencia de mejora en el desarrollo histórico, un efecto pequeño en similitud inglesa y un beneficio acotado al combinar semántica y coincidencia léxica en una validación de 26 consultas. IFEval no demuestra una mejora general. El resultado de GSM8K cambia de dirección con la regla de extracción. El rendimiento de generación, los embeddings, el enrutador y el renderizado asistido responden preguntas distintas. No hay fundamento para un puesto mundial ni para autonomía general.

**Próxima decisión.** Comparar los tres codificadores con el mismo catálogo independiente en español e inglés, un baseline léxico robusto y negativos fuera de dominio. Mantener fija la extracción y calibrar rechazo solo en desarrollo. Para generación, investigar en nuevas familias si los errores provienen del cálculo, la copia de ejemplos o el formato final antes de plantear cambios de pesos. Reservar las tareas ya vistas para regresión. No se preparó ni publicó material audiovisual.
