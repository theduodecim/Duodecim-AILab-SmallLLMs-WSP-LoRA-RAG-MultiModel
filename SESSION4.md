# Duodecim · Sesión 4 · LoRA frente a WSP

**14 de diciembre de 2026 · Se conserva V10.** La sesión produjo controles nuevos, datos auditados y una ruta reproducible de entrenamiento. No hay evidencia experimental sobre el rendimiento de LoRA. La prueba mínima se detuvo al comprobar las dependencias, antes de cargar el modelo. Hubo cero pasos de optimización, cero pilotos y ninguna exportación.

[Panel](lora_lab/index.html) · [Comparación JSON](lora_lab/comparison.json) · [CSV](lora_lab/comparison.csv) · [Protocolo](lora_lab/SESSION4_PROTOCOL.md) · [Estado de ejecución](lora_lab/results/preflight.json)

## Ejecución e integridad

Se verificó el bundle wsp-session3.bundle y se recuperó su rama en research/session4-lora. El punto de partida es 0bcbbce4fc0f3ce167bd2cdeced9a8bb2eb495cc. Git no resolvió github.com desde la terminal. Se recuperaron los cuatro archivos publicados y los metadatos del commit por el conector GitHub. Se comprobaron los identificadores de los cuatro blobs, el árbol y el commit de origin/main c58d0c0e34560fb1b556df372523f45eeb0db6bf. La fusión 4d647a7 conservó el informe de la sesión 3 y la nueva sección de sesión 4 en el README.

Los metadatos Git principales son de solo lectura. El historial de investigación está en benchmarks/session3.git, en una rama independiente de la de sesión 3. Los archivos de trabajo incluyen la actualización y el git status principal los muestra como cambios locales sobre 29afada. No se publicó nada, no se cambió el otro worktree y no se sustituyó el modelo del agente. El paquete local benchmarks/wsp-session4.bundle contiene el historial verificable, sin modelos ni entornos.

La [auditoría](lora_lab/results/integrity.json) comprobó los 22 GGUF de V0 a V21 frente a sus SHA-256 anteriores, los tres bundles previos y la igualdad de las formas de los 148 tensores, vocabulario y plantilla de ambos controles. Cada GGUF mide 229.312.224 bytes (229,31 MB). Los controles tienen 354.483.968 parámetros.

## Qué se pudo ejecutar

Se realizaron **480 respuestas medidas** en la GTX 1660 Ti, 240 por control. Se excluyeron calentamientos, ensayos sintéticos y verificaciones de tokenización. Todas las inferencias fueron locales, en serie, con llama.cpp CUDA b12977, chat Jinja, semilla 42 y temperatura cero, sin agente, RAG, herramientas, gramáticas adicionales ni fragmentación. El evaluador histórico se conservó íntegro. Se usaron ventanas de 2.048 y salida máxima de 256 para las 100 originales, y 4.096 y 1.024 para las demás.

| Métrica | [V0](lora_lab/results/control.json) | [V10](lora_lab/results/v10.json) |
|---|---:|---:|
| Aciertos históricos | 34/100 | 42/100 |
| Matemática | 1/30 | 1/30 |
| Lógica | 21/30 | 21/30 |
| Instrucciones | 5/20 | 10/20 |
| Español | 7/20 | 10/20 |
| Cobertura de requisitos en 36 casos | 31,48 % | 46,30 % |
| Hechos conservados sin orden | 34,26 % | 49,07 % |
| Estrictos · semánticos · formato sobre 36 | 6 · 10 · 15 | 11 · 15 · 21 |
| Casos con conflictos | 13 | 9 |
| Nuevas tareas de desarrollo | 0/32 | 0/32 |
| Variación de posición | 0/24 | 0/24 |
| Familias de validación interna | 0/48 | 0/48 |
| pp512 en tok/s | 3.493,84 ± 239,14 | 3.371,82 ± 68,77 |
| tg256 en tok/s | 424,86 ± 6,82 | 403,61 ± 11,95 |
| Latencia mediana de las 36, ms | 160,13 | 188,53 |
| VRAM global tras la carga, MiB | 2.583 | 2.629 |

Los textos y puntajes de los 136 casos comunes por control se reprodujeron exactamente frente a sesión 3. V10 ganó cinco aciertos estrictos en la batería de 36 sin perder ninguno. La diferencia de cobertura fue de 14,81 puntos, con desviación pareada entre tareas de 33,28 puntos. No se infiere significancia. La dispersión de la velocidad proviene de cinco repeticiones por modelo de llama-bench con -ngl 99 -fa on -p 512 -n 256 -r 5. La VRAM es una lectura puntual de todo el dispositivo. El umbral sintético de 200 tok/s se superó. Ninguna de las respuestas correctas de las 36 tareas alcanzó 256 tokens, por lo que la generación sostenida correcta queda sin demostrar.

## Qué revelaron los fallos

- **Formato frente a contenido.** Se fijaron [32 sondas](lora_lab/probes.json) de desarrollo en 54162ba antes de medirlas. Ambos controles cumplieron la sintaxis en 30/32, sin resolver íntegramente ninguna. En P12 apareció el modelo C8 dentro de una explicación en lugar del objeto JSON solicitado. Un cero estricto no significa ausencia de toda información útil. [Salidas V0](lora_lab/results/probes-control.json) · [Salidas V10](lora_lab/results/probes-v10.json)
- **Sensibilidad a la posición.** Veinticuatro sondas compartían la misma instrucción de respuesta corta. Al moverla al inicio sin cambiar palabras, V10 pasó de responder 7 en P19 a calcular 29, con una explicación no solicitada. Se recuperó un resultado semántico y ninguno estricto. Es un diagnóstico exploratorio de contexto. Los cuatro ejercicios de retención comparten estructura y parte de las consignas son deliberadamente exigentes. Los resultados no estiman la precisión general en español. [V0](lora_lab/results/position-control.json) · [V10](lora_lab/results/position-v10.json)
- **Validación interna.** Se midió coincidencia de respuesta completa tras normalizar Unicode y extremos, con igualdad estructural para JSON. En las seis tareas de campo faltante V0 identificó el campo correcto dentro de una frase en seis ocasiones y V10 en cinco. En las seis negaciones V10 repitió la afirmación original en cinco y V0 en dos. En llaves-04 V10 invirtió 56 y 75 entre dos claves. Quitar las cercas de Markdown no recuperó ningún objeto correcto en esa familia. Estos recuentos se calcularon después y no cambian el puntaje. [Diagnóstico](lora_lab/results/diagnostics.json) · [V0](lora_lab/results/internal-control.json) · [V10](lora_lab/results/internal-v10.json)

Las 32, 24 y 48 tareas tienen objetivos distintos y no se suman para obtener una precisión global. La validación interna ya es conocida. Se reservó la prueba final de al menos 24 consignas inéditas para después de congelar un candidato LoRA. No se generó ni se usó para selección.

## Datos sintéticos

[384 pares de entrenamiento](lora_lab/data/train.jsonl) · [48 de validación](lora_lab/data/valid.jsonl) · [Manifiesto y hashes](lora_lab/data/manifest.json) · [Generador](lora_lab/corpus.py)

Se completó el trabajo de datos independiente del bloqueo. La versión 4.1 usa la semilla 412143, 24 familias de entrenamiento y 8 distintas de validación interna. Incluye relaciones, rectificaciones, extracción con distractores, transferencia entre variables, deducción, cálculo, gramática española, agrupación, filtrado, selección y abstención de herramientas, JSON, Markdown y respuestas extensas. Las 16 instancias de cada familia de entrenamiento comparten estructura. Esta regularidad limita la diversidad y puede favorecer la memorización.

El generador no lee benchmarks. Se congeló el corpus en d0c8bb9. Se revisaron muestras de las 24 familias de entrenamiento y se verificaron invariantes de los 432 pares con [comprobaciones adicionales](lora_lab/check_data.py). Después del cierre de datos, [un control automatizado y agregado](lora_lab/results/screen.json) contrastó 117.504 pares contra seis conjuntos, incluido el holdout únicamente para detectar solapamientos. No se enviaron ejemplos al generador ni al entrenador. No hubo coincidencias normalizadas de consignas, secuencias compartidas de seis palabras ni coincidencias exactas de etiquetas de cinco o más palabras cuando estaban disponibles. El máximo Jaccard de raíces y conceptos de operaciones fue 0,3529 frente al umbral heurístico 0,60. No se puede descartar toda paráfrasis ni la coincidencia fortuita de números breves.

El [control con el tokenizador GGUF de V0](lora_lab/results/tokenizer.json) usó el servidor real para verificar el prefijo de entrada y la frontera de la respuesta. El servidor trata el último mensaje de asistente como continuación. Se incluyó explícitamente EOT 7 al calcular longitudes. El máximo fue 510 tokens y la mediana 76 en entrenamiento. Diez objetivos alcanzaron 256 tokens. Ninguno requirió truncamiento. Los identificadores y la máscara reales de Transformers se deben volver a comprobar en la ruta nativa. Solo se ensayó la lógica de máscara con un tokenizador de prueba.

## Bloqueo y condiciones de reanudación

- Preflight local con Python 3.12.10 en .venv, GTX 1660 Ti de 6.144 MiB, capacidad 7.5 y 4.557 MiB libres inicialmente. Había unos 140 GB libres en la unidad de trabajo y 17,03 GB de RAM física con 3,39 GB disponibles. El alias py no se pudo iniciar en este entorno. Se usó la instalación local de Python 3.12.
- El [modelo oficial de instrucciones](https://huggingface.co/LiquidAI/LFM2.5-350M/tree/9921cd4d82c0e3986887aa4b376f9446729ef8a3) usa la [licencia LFM1.0](https://huggingface.co/LiquidAI/LFM2.5-350M/blob/main/LICENSE), separada de la del código. Se fijó el SHA-256 publicado del [Safetensors de 709 MB](https://huggingface.co/LiquidAI/LFM2.5-350M/blob/main/model.safetensors) en native.py. No se dispone de una copia local verificada. La guía TRL actual de Liquid usa un ejemplo de LFM3 y la de Unsloth usa otros tamaños. La configuración propuesta se basa en el [código LFM2 de Transformers](https://github.com/huggingface/transformers/blob/v5.2.0/src/transformers/models/lfm2/modeling_lfm2.py). Su compatibilidad concreta en esta GPU queda por comprobar.
- La resolución de nombres falló con código 11001 en download.pytorch.org, pypi.org y huggingface.co. Se intentaron pip en el entorno aislado, la descarga fijada, la importación de torch y la entrada real de la prueba mínima. La descarga se interrumpió en LICENSE. El intento de instalación de diagnóstico de huggingface_hub 0.36.0 no instaló nada. La receta final fija la rama 1.x necesaria para Transformers 5.2. El intento de reanudación reprodujo el bloqueo. No hubo forward, backward, pérdida, medición de memoria de entrenamiento, guardado, fusión, conversión nativa ni GGUF LoRA.
- Se comprobó que llama-quantize está instalado y que el código b12977 contiene soporte de conversión LFM2. El conversor Python completo y sus dependencias tampoco están instalados. No se entrenó sobre un GGUF ni se emplearon otros modelos o servicios de entrenamiento.

## Reproducción local

Con acceso de la terminal a los repositorios oficiales de dependencias y al checkpoint, desde la raíz del proyecto se puede reanudar con un comando.

~~~powershell
.\lora_lab\resume.ps1
~~~

El [lanzador](lora_lab/resume.ps1) comprueba los datos, descarga exclusivamente el snapshot fijado, prepara las dependencias en entornos aislados y ejecuta [seis pasos mínimos](lora_lab/train_local.py) con datos sintéticos separados. Debe validar gradientes finitos, escritura y recarga. Solo entonces arranca un piloto nuevo desde el nativo sin el adaptador de prueba. Se eligió **un piloto**, rango 8, alpha 16, LR 0,0001, una época, lote 1, acumulación 4, longitud máxima 576 y FP32 con checkpointing. Se espera intervenir q_proj y v_proj en seis bloques para probar la selección y transferencia de información. El código exige identificar 12 proyecciones lineales en el modelo cargado, enmascara el prefijo y conserva el EOT. Se detiene ante errores de memoria o pérdida no finita. Si no baja la pérdida de validación se retiene el registro y se detiene la exportación. Un fallo parcial conserva el directorio del ensayo para revisión.

La [comparación nativa](lora_lab/native_eval.py) se conserva aparte. La [exportación](lora_lab/export_local.py) usa el mismo conversor y cuantizador para el control sin entrenamiento y el modelo fusionado. Se comprueban las salidas antes y después de fusionar y las respuestas del GGUF, más parámetros, vocabulario, plantilla, tamaño y hashes. El destino previsto es models/Duodecim-LFM-350M-LoRA-v1.gguf. Los adaptadores, logs y entornos de conversión quedan en benchmarks/session4. La ruta posterior a la descarga sigue sin prueba integral.

El [criterio de decisión](lora_lab/pilot.json) exige mejorar la cobertura en 10 puntos frente a V10 y superar al control convertido, ganar en restricciones y completitud sin perder en las cuatro categorías históricas ni sumar conflictos. Exige además parámetros constantes, tamaño dentro del 3 %, 200 tok/s en tg256 y en salidas correctas suficientemente largas. El informe congela el candidato medido antes de la confirmación independiente. No se reemplaza V10 automáticamente.

Para auditar en el equipo actual sin red, los siguientes comandos usan los datos y controles existentes. evaluate_local.py, probes.py e internal.py reutilizan registros verificados si ya existen. La repetición de mediciones requiere una copia separada sin esos registros. Ningún script modifica los evaluadores históricos.

~~~powershell
git bundle verify .\benchmarks\wsp-session4.bundle
.\.venv\Scripts\python.exe lora_lab\check_data.py
.\.venv\Scripts\python.exe lora_lab\verify.py
.\.venv\Scripts\python.exe lora_lab\report.py
.\.venv\Scripts\python.exe lora_lab\test_local.py
~~~

Se comprobaron los datos y enlaces del panel por código. Los intentos de inspección visual en Chrome y Edge sin interfaz no consiguieron abrir una página en este entorno. No se modificaron RAG, el acceso web del agente ni el renderizador de PDF.
