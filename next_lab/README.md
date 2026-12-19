# DuodecimModel Next Generation · NG1

**19 dic 2026 · Evaluación internacional posterior.** [Panel comparativo](index.html#international-J) · [Método, fuentes y límites](../docs/progress/2026-12-19-international.md) · [Reanudar sin duplicar casos](RESUME.md#evaluación-internacional). Las tablas históricas de NG1 mantienen su protocolo original.

**Conservar V10 como referencia general.** Hybrid es el candidato experimental congelado. Combinó la destilación de respuestas de Qwen4, LoRA por dificultad y las ediciones de V10. Logró tres aciertos adicionales frente a V10 en 32 casos independientes. Perdió un caso de lógica histórica y 10,19 puntos de cobertura S3. Ninguna variante cumplió los criterios de promoción.

[Bitácora](../docs/progress/2026-12-19-next-generation.md) · [Panel local](index.html) · [Datos](evolution.json) · [CSV](evolution.csv) · [Diseño previo](design.md) · [Métodos](METHODS.md) · [Reanudación](RESUME.md) · [Verificación](hashes.json) · [Ejemplo PDF](documents/ejemplo/notas.pdf)

## Qué se midió

Se ejecutaron los diez modelos en la misma GTX 1660 Ti con llama.cpp b12977, temperatura cero y semilla 42. Cada fila corresponde a un GGUF local de 354.483.968 parámetros. El conjunto histórico y S3 se conservan sin editar. NG1 dev sirvió para comparar variantes. Después de [congelar los hashes](locked.json) se midieron NG1 final y los 12 casos profesionales. No se reajustó el modelo. La última columna es velocidad sintética de generación de 256 tokens, media de cinco pasadas.

| Modelo | Histórico /100 | S3 /36 | Cobertura S3 | Conflictos S3 | NG1 dev /32 | Final /32 | Profesional /12 | TG256 tok/s |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Original | 34 | 6 | 31,48 % | 13 | 3 | 2 | 0 | 476,8 |
| V10 | 42 | 11 | 46,30 % | 9 | 3 | 1 | 0 | 480,5 |
| Nativo reconvertido | 36 | 6 | 34,26 % | 12 | 3 | 3 | 0 | 444,5 |
| LoRA v1 anterior | 33 | 16 | 50,89 % | 12 | 6 | 2 | 0 | 477,8 |
| WSP sobre reconversión | 43 | 10 | 41,67 % | 10 | 2 | 1 | 0 | 441,0 |
| Mixed | 34 | 8 | 33,33 % | 7 | 4 | 3 | 0 | 463,6 |
| Curriculum | 36 | 8 | 30,56 % | 9 | 4 | 3 | 0 | 468,4 |
| **Hybrid** | **41** | **11** | **36,11 %** | **7** | **5** | **4** | **0** | **412,1** |
| Half | 34 | 7 | 33,33 % | 9 | 4 | 3 | 0 | 370,7 |
| Blend | 39 | 10 | 36,11 % | 7 | 5 | 4 | 0 | 437,4 |

El mejor histórico aislado fue WSP sobre reconversión y la mayor cobertura fue la de LoRA v1. Los dos presentan regresiones. Hybrid ganó la suma exploratoria de los tres bancos de desarrollo entre los nuevos modelos, 57/168. La repetición reprodujo las 168 respuestas exactas. No se repitió el entrenamiento con otra semilla. El archivo final es models/DuodecimModel-Next-Hybrid.gguf, ocupa 229.314.592 bytes y su SHA-256 es 72b7beaf880c9840b62b00a34044015dd632cfa386cd9dbad18a054f321908a1.

### Cómo leer las seis variantes

| Variante | Cambio frente a su base | Evidencia |
|---|---|---|
| WSP | Replica las ediciones de V10 sobre el nativo reconvertido | [Tensores y SHA-256](results/WSP-weights.json) |
| Mixed | Destila respuestas con repaso en orden aleatorio | [Entrenamiento](results/Mixed-train.json) · [F16 frente a Q4](results/Mixed-precision.json) |
| Curriculum | Usa los mismos ejemplos en orden de dificultad | [Entrenamiento](results/Curriculum-train.json) · [F16 frente a Q4](results/Curriculum-precision.json) |
| Hybrid | Aplica el delta WSP de V10 a Curriculum cuantizado | [Ediciones](results/Hybrid-weights.json) · [Repetición](results/Hybrid-repeat.json) |
| Half | Reduce a la mitad la actualización de Curriculum antes de fusionar y cuantizar | [Fusión](results/Half-weights.json) |
| Blend | Aplica el delta WSP de V10 a Half cuantizado | [Ediciones](results/Blend-weights.json) |

Los cuatro controles ya existían. El [control F16](results/native-precision.json) se compara con su propia reconversión Q4. Todos los GGUF de despliegue conservan el número de parámetros. Los archivos F16 son intermedios locales.

## Qué mejoró y qué se perdió

* Frente al original, Hybrid sumó 7 puntos en el histórico, equivalentes a una mejora relativa del 20,6 % sobre 34/100. Ganó nueve casos y perdió dos. El resultado queda debajo de la meta orientativa del 30 %. Los cambios fueron 1 a 1 en matemática sobre 30, 21 a 20 en lógica sobre 30, 5 a 10 en instrucciones sobre 20 y 7 a 10 en español sobre 20. V10 ya igualaba esas dos últimas cifras.
* Frente a V10, Hybrid ganó dev-logic-11 y perdió dev-logic-09 y dev-logic-27. En S3 cambió D25 por D14. Se mantuvo la retención de 6/6. La cobertura de variables cayó de 50,0 % a 33,3 % y la de síntesis de 77,8 % a 33,3 %. Ambos quedaron en 0/6 de completitud estricta. No se registraron respuestas truncadas por el límite de 1.024 tokens en S3.
* Frente al control WSP reconvertido, sumar el adaptador redujo el histórico de 43 a 41, elevó NG1 dev de 2 a 5 y NG1 final de 1 a 4. Se redujeron conflictos y cayó la cobertura. A media escala, Blend no recuperó la lógica. No se justifica seguir escalando el corpus con esta receta.
* En la validación independiente Hybrid acertó NGF10 y NGF12 de lectura de código, NGF23 de estructura y NGF25 de extracción. V10 acertó NGF23. Los tres cambios favorables y ninguno desfavorable dan p bilateral exacta de 0,25, sin ajuste por comparaciones múltiples. Frente al original ganó tres y perdió uno, p = 0,625. La comparación contra la reconversión fue 4 a 3. Son indicios acotados. El bajo recuento impide afirmar una ganancia general. Ver [diferencias pareadas](paired.json).
* En NG1 final Hybrid recuperó 9 de 56 valores verificables, con 23 equivocados y 24 omitidos bajo el analizador. En el banco profesional recuperó 4 de 32 y no completó ningún caso. En P05 eligió martes pese a dos versiones incompatibles. En P09 confundió un capítulo con el título. V10 satisfizo los datos de P03 y P09 dentro de bloques Markdown que infringían el formato. La rúbrica separa esos fallos. En una prueba posterior de copia libre de 30 líneas, el original, V10 y Hybrid terminaron por decisión del modelo sin reproducir correctamente ninguna de las tres listas. Hybrid produjo 15, 5 y 23 tokens de los 768 permitidos.

## Transferencia y cuantización

El frontend HTTP de Strata no pudo iniciar su motor. Se usó la API nativa local del mismo ejecutable, con el perfil instalado. Los diez lotes tardaron 359,1 segundos, sin incluir la carga. Qwen4 acertó 5/8 en la submuestra común de desarrollo y 8/8 en contenido, con tres fallos de envoltura Markdown. Hybrid obtuvo 1/8 estricto. La muestra es demasiado chica para ordenar familias de modelos. No se atribuye al profesor la autoría de las preguntas ni se mezclaron pesos de arquitecturas incompatibles.

Se validaron 68 de 80 respuestas, 60 para entrenamiento y ocho para validación. Se añadieron 30 ejemplos de repaso. Ambos pilotos ajustaron 172.032 parámetros LoRA y produjeron checkpoints en los pasos 11 y 23. La pérdida media de validación pasó de 2,353 a 1,776 en Mixed y 1,751 en Curriculum. Ambos eligieron el paso 23. El pico registrado por PyTorch fue 1,63 GiB aproximadamente. Las diferencias máximas en la prueba de fusión estuvieron por debajo de 0,00005. La pérdida no indica por sí misma generalización.

El [coseno entre actualizaciones LoRA](alignment.json) fue 0,849. Para medir el efecto de cuantizar se restó el control reconvertido en cada precisión y se compararon las doce proyecciones antes y después. Los cosenos F16 frente a Q4 fueron 0,124 en ambos pilotos y 0,258 en LoRA v1. La cuantización cambió la geometría de una actualización pequeña. En NG1 dev la comparación F16 contra Q4 produjo exactamente los mismos aciertos estrictos en los 96 pares probados. Solo 12/32 textos de la base y 15/32 de cada piloto fueron idénticos. Esta medición descarta una pérdida neta de aciertos por cuantización en ese banco. No permite extrapolar al resto de tareas.

## Rendimiento y documentos

Hybrid obtuvo [412,1 ± 20,4 tok/s en TG256](results/bench-Hybrid.json) y 3.469,7 tok/s en PP512. Su primera medición coincidió con análisis de archivos en CPU y hubo variación de carga. En una segunda medición de TG256 sin ese análisis dio 449,0 tok/s. Con Flash Attention desactivada dio 435,7, con caché Q8 dio 445,4 y con batch 256, microbatch 128 y dos hilos dio 479,1. El último ensayo cambia tres parámetros a la vez y no se adoptó como configuración oficial. Se mantuvo la configuración original para comparar calidad. No se atribuye a los pesos una aceleración del motor.

La VRAM total observada al cargar Hybrid pasó de 700 a 1.086 MiB. Se registraron 6.851 MiB de RAM disponible en la instantánea de esa ejecución. Las siguientes medianas proceden de tres respuestas libres por longitud en la primera pasada. Algunas muestras son muy breves. El objetivo de 200 tok/s se superó en TG256. La brevedad de las salidas impide afirmar que se sostengan 200 o 300 tok/s al generar respuestas largas, correctas y completas.

| Entrada en tokens | Salida mediana | Primer contenido ms | Total ms | Generación tok/s |
|---:|---:|---:|---:|---:|
| 77 | 5 | 41,5 | 58,0 | 244,7 |
| 1.149 | 3 | 376,4 | 401,9 | 206,5 |
| 3.709 | 11 | 1.258,0 | 1.316,5 | 292,9 |

El valor de perplejidad local fue 830,77 en Hybrid, 728,50 en V10 y 722,90 en el original. Son solo cuatro bloques de contexto 256 y la incertidumbre es grande. La plantilla renderizada de la primera entrada profesional coincidió en los diez servidores. La comprobación local de una continuación forzada conservó la probabilidad del token de prueba. No se ejecutaron ni se descargaron los benchmarks públicos del arnés de EleutherAI. El detalle de compatibilidad está en METHODS.md.

En la [clase sintética](documents/clase.txt) Hybrid eligió R1 y R5 con un esquema restringido, sin activar respaldo. Python preservó las citas y ReportLab produjo [tres páginas](documents/ejemplo/notas.pdf), [Markdown](documents/ejemplo/notas.md) y [JSON](documents/ejemplo/notas.json). En la prueba de 41 unidades y dos niveles de selección se conservaron cuatro tareas y tres entradas en revisión. Las citas R8 y R12 omitieron la decisión final. Se añadió un bloque de decisiones de la fuente en la portada y se comprobó el texto de las dos portadas conservando idénticas selecciones. La mejora depende de las etiquetas y del programa, no acredita una capacidad intrínseca nueva.

### Evidencia por tarea

En [results](results/) se conservan las respuestas y las calificaciones por variante. Los nombres con `-dev` reúnen el histórico, S3 y NG1 dev. Los sufijos `-final` y `-professional` identifican las pruebas posteriores a la selección. El [CSV](evolution.csv) reúne también PP512, perplejidad local, tiempos y hashes. Los archivos `bench-*.json` conservan las pasadas de llama-bench con el nombre del GGUF en lugar de la ruta del equipo.

- [Resultados independientes de Hybrid](results/Hybrid-final.json) · [Tareas profesionales](results/Hybrid-professional.json) · [Copia libre](results/Hybrid-copy.json) · [Ajustes de inferencia](results/Hybrid-tuning.json).
- [Acta de reunión](documents/reunion/acta.txt) · [PDF inicial](documents/reunion/original.pdf) · [PDF con decisiones](documents/reunion/notas.pdf) · [Markdown](documents/reunion/notas.md) · [JSON de fuente y selección](documents/reunion/notas.json) · [Comprobaciones de portada](results/cover.json).

## Próxima investigación

Conservar V10, el adaptador Curriculum y el GGUF Hybrid. Para una sesión posterior conviene reservar nuevas familias completas de validación y comparar longitudes de respuesta con y sin repaso extenso. Probar supervisión de listas completas y cierre final bajo un presupuesto fijo de tokens. Medir retención de variables, casos contradictorios y fin de turno antes de ampliar datos. Las baterías finales aquí publicadas ya fueron observadas y deben quedar como regresión. No se requieren cambios del entorno para consultar estos resultados.
