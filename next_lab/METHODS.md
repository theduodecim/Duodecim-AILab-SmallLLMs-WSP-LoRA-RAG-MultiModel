# Qué se transfirió y cómo se midió

## Auditoría y antecedentes

El árbol principal local estaba en 6eb8016 con la investigación anterior incorporada. Se recuperaron las referencias d6b8dca, b36751c, 0bcbbce y 0b505ef del historial independiente. Se mantuvieron los bundles y las variantes de sesiones anteriores. La rama local research/next utiliza los metadatos independientes de benchmarks/session3.git e índice propio en benchmarks/next. El árbol principal conserva su rama. El cierre experimental quedó en un bundle local. La [bitácora de publicación](../docs/progress/2026-12-19-next-generation.md) identifica los commits equivalentes de GitHub.

La GTX 1660 Ti tiene 6.144 MiB y capacidad CUDA 7.5. Se midió un enlace PCIe 3.0 x8 en esta auditoría. La RAM física es de 17.033.981.952 bytes. Al inicio había unos 44,9 GB libres en la unidad. Se usaron las instalaciones presentes, incluidas la instantánea oficial 9921cd4d82c0e3986887aa4b376f9446729ef8a3 de LiquidAI/LFM2.5-350M, la conversión llama.cpp 1579b02545274244eb159d204218d8dfab37baf0 y los ejecutables b12977. Se verifican SHA-256 de pesos, binarios y datos. No se requieren instalaciones para repetir el piloto en este equipo.

## Profesor y alumno

| Propiedad | Qwen4 local | LFM2.5 local |
|---|---:|---:|
| Arquitectura | qwen4exp, MoE | lfm2, híbrida densa |
| Bloques | 40 | 16 |
| Ancho oculto | 2048 | 1024 |
| Cabezas / KV | 16 / 2 | 16 / 8 |
| Vocabulario | 248320 | 65536 |
| Tensores GGUF | 1021 en trunk40 | 148 |
| Cuantización | UD-IQ4_XS y PLE propia | Q4_K_M |

El alumno comparte entrada y salida de tokens. Solo los bloques 2, 5, 8, 10, 12 y 14 tienen atención. El resto usa convoluciones cortas. El profesor enruta entre 256 expertos. La coincidencia de 16 cabezas no establece correspondencia entre canales, claves, vocabularios ni rutas. Una proyección aprendida entre espacios requeriría pares de activaciones alineados a fragmentos de texto y un experimento aparte. No se copiaron tensores entre arquitecturas.

La interfaz HTTP de Strata en 127.0.0.1:8080 respondió a GET /v1/models con el identificador qwen4-35b-a3b-ud-iq4_xs, estado unloaded y contexto 32768. POST /v1/chat/completions devolvió 503 al iniciar el subproceso del motor en Windows, con WinError 5. No se pudo verificar top_logprobs por HTTP. Se preserva la prueba en strata_local.py. Se ejecutó el mismo motor 0.1.83 mediante su API local de líneas --serve, sin modificar Strata. El perfil y los pesos provienen de la instalación, con salidas de diagnóstico en benchmarks/next. El tokenizer del pack es un descriptor de Strata y no un tokenizer HF autónomo. Se usó el tokenizer instalado, la plantilla de un turno con esfuerzo off y decodificación greedy. La comprobación breve devolvió Lake. La CLI ofrece volcado de logits, pero no se extrajeron ni alinearon logits o estados ocultos. La generación de respuestas del profesor es la única fuente de supervisión nueva.

## Procedencia de los ejemplos

Se definieron sintéticamente tareas y verificadores antes de solicitar respuestas. Cada solicitud contiene ocho ejercicios con una línea por solución. El autor de los enunciados es el generador local del proyecto, el de las respuestas es Qwen4. Se guarda la salida completa, incluyendo errores. La separación de líneas admite una numeración simple y elimina espacio exterior. Se rechazan lotes de tamaño incorrecto y respuestas que difieren de la clave algebraica, lingüística o de extracción. El JSON debe coincidir en claves, tipos y valores. No se ejecuta código propuesto por modelos. Se mide predicción de resultados y tipos de fragmentos pequeños escritos para el piloto.

Los diez lotes contienen 3.046 tokens de entrada y 448 generados en 359,107 s de solicitudes acumuladas, excluida la carga. Se aceptaron 68 de 80, con 7 de lógica, 8 de matemática, 11 de código, 10 de instrucciones y 8 en cada área restante. Doce descartes, incluidos errores aritméticos, inversión de orden, inferencias equivocadas y diferencias de capitalización. Los filtros son conservadores. En particular Falso frente a falso no representa un error conceptual. Se conservan 60 respuestas para entrenamiento y una por área para monitoreo. Las ocho comparten plantillas con el entrenamiento, por lo que su pérdida solo selecciona checkpoint. Se recuperan 30 mensajes del conjunto de entrenamiento de la sesión 4, tres por área. No se incluyen sus casos de evaluación. Se comprobó que las 110 entradas candidatas fuesen únicas y disjuntas de las 200 entradas de los cuatro bancos mediante igualdad tras eliminar signos, espacios y diferencias de mayúsculas. Esta comprobación no detecta paráfrasis. El holdout histórico permanece cerrado.

## Intervenciones

WSP significa aquí editar pesos existentes sobre la misma base, con coordenadas verificadas y medición antes y después. Se aplica el delta V10 menos V0 al GGUF correspondiente por nombre de tensor y desplazamiento relativo. Se exigen identidad de vocabulario, geometría y bytes de cada región original. Se modifican 12 multiplicadores de superbloques Q6_K de tres filas de token_embd.weight, las normas attn_q_norm de los bloques 10, 12 y 14 y los filtros shortconv.conv de 3 y 4. El conteo de 9.344 se refiere a valores efectivos alterados, no al número de bytes. El original permite revertir la operación seleccionando el padre. Es una réplica del mecanismo de V10 sobre otra conversión. La plantilla almacenada de los dos GGUF originales difiere de la de la conversión local.

En las dos destilaciones se entrenan solo las matrices A y B de 12 proyecciones Q y V, con la base congelada en FP32, pérdida en la respuesta y el token de cierre. Se usa PEFT y AdamW. El pico de memoria reportado por PyTorch es el del proceso de entrenamiento. La comparación controla semilla, conjunto, épocas y escala. El orden cambia los minibatches, de modo que una sola semilla no basta para generalizar el efecto. Se elige por pérdida media por ejemplo. La fusión offline se verifica comparando la distribución de logits en una posición de una entrada reservada antes y después de fusionar. Esta comprobación no mide la pérdida de calidad al cuantizar. La calidad publicada corresponde a la variante cuantizada real. QLoRA no era necesaria para encajar en memoria y bitsandbytes no estaba presente.

El vector aprendido es el conjunto de actualizaciones densas de cada proyección, calculadas como 2 BA. En alignment.json se comparan sus normas de Frobenius y cosenos sobre los bloques alineados, sin comparar directamente los factores de bases arbitrarias. WSP y LoRA tocan regiones diferentes en estas recetas. Las ediciones WSP de este experimento se aplican tras la cuantización. El efecto de combinarlas debe medirse porque la inferencia es no lineal.

## Evaluaciones externas y límites

Se investigó el [arnés de EleutherAI](https://github.com/EleutherAI/lm-evaluation-harness#evaluating-gguf-models-served-by-llamacpp). No se encontraron lm_eval, datasets ni los corpus requeridos en el entorno de evaluación. No se descargaron. En b12977 una prueba con echo y logprobs devolvió la distribución de un único token generado, sin probabilidades de los tokens del prompt. El adaptador GGUF documentado en la rama principal usa tokenización del servidor y fuerza un token por petición con logit_bias. La comprobación acotada en control-professional.json compara la probabilidad de un token alternativo antes y después de forzarlo. No se considera una certificación de toda la implementación. El backend chat permite evaluar generación. No se debe calcular la probabilidad de una secuencia sumando solo candidatos top-k de una devolución libre.

| Prueba pendiente | Diseño compatible a investigar | Coste o condición |
|---|---|---|
| GSM8K y MGSM | Generación y comparación de valor final por idioma | Reservar presupuesto de salida y publicar recuento por idioma |
| IFEval | Generación y comprobadores oficiales de restricciones | Distinguir exactitud por instrucción y por prompt |
| ARC-Easy, ARC-Challenge, HellaSwag, MMLU, WinoGrande | Log-verosimilitud por opción con el adaptador GGUF comprobado | Una consulta por token de continuación, semilla y subconjunto fijos antes de medir |
| TruthfulQA | Separar opción múltiple de respuesta abierta | La coincidencia de palabras no acredita veracidad |
| HumanEval y MBPP | pass@1 con pruebas unitarias oficiales | Requieren ejecución aislada y revisión previa del entorno |
| Perplejidad | llama-perplexity del motor local | Corpus y tokenizer idénticos, sin comparar contra otra tokenización |

El texto de PPL local contiene las fuentes sintéticas del banco profesional sin sus instrucciones ni claves. Es pequeño y temático. Los 12 casos profesionales evalúan extracción, orden, rechazo de instrucciones incrustadas, contradicciones, consigna educativa, JSON y Markdown mediante rúbricas cerradas. No hay una evaluación humana de elegancia, claridad o utilidad laboral. El banco nuevo incluye también pruebas de idioma y lectura de código. Los registros de errores distinguen campos equivocados, omitidos y adicionales. Una salida que no se pudo analizar puede computar como omisión aun si contiene un dato correcto en prosa.

Los intervalos de tiempo provienen del reloj monotónico del cliente. La TTFT mide la llegada del primer fragmento con contenido. Hay calentamiento y no se cuenta la carga. Los registros de memoria y potencia de nvidia-smi son instantáneos del equipo, no picos aislados ni energía integrada. Por eso no se informan julios. No se cambiaron controladores, núcleos CUDA ni configuración general. El efecto de la configuración del motor se informa aparte.
