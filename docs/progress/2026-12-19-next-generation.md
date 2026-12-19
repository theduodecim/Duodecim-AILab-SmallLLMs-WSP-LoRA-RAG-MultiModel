# DuodecimModel Next Generation · 19 de diciembre de 2026

Sesión del 18 al 19 de diciembre, UTC−3 · `research/next` · GTX 1660 Ti de 6 GB · llama.cpp b12977 · LFM2.5-350M Q4_K_M.

**Se conserva WSP V10.** Hybrid fue la variante experimental seleccionada para comprobación. Su mejora en tres preguntas independientes frente a V10 convivió con una regresión en lógica y una pérdida de 10,19 puntos porcentuales de cobertura S3.

## 18 de diciembre · controles y profesor

Tras [LoRA V1](../../lora_lab/PROGRESS_2026-12-15.md) y las [observaciones de fidelidad](2026-12-15-summary-quality.md), se compararon el original, V10, el checkpoint nativo reconvertido y LoRA V1. Se fijaron [el diseño](../../next_lab/design.md) y las baterías NG1. La inferencia de los alumnos usó temperatura cero y semilla 42. La reconversión permitió comparar variantes sobre una misma base. Para promover una variante debía superar el histórico y NG1 dev de V10, mantener las categorías y S3 sin sumar conflictos y alcanzar 200 tok/s sintéticos.

El servidor HTTP de Strata devolvió 503 al cargar el motor. Se usó su interfaz nativa local para generar respuestas de Qwen4-35B-A3B. Se aceptaron [68 de 80](../../next_lab/data/validated.jsonl) y se conservaron los [12 rechazos](../../next_lab/data/rejects.jsonl). Se reservaron ocho ejemplos para monitorizar la pérdida y se añadieron 30 de repaso a los 60 de entrenamiento. El profesor aportó respuestas verificadas. Las diferencias de arquitectura y vocabulario descartaron una copia directa de matrices.

## 19 de diciembre · entrenamiento y selección

[Mixed](../../next_lab/results/Mixed-train.json) y [Curriculum](../../next_lab/results/Curriculum-train.json) ajustaron las proyecciones Q y V con los mismos datos en distinto orden. Se utilizó LoRA de rango 8, una época y semilla 641. En los dos pilotos se eligió el paso 23 por pérdida de validación. Se fusionaron los adaptadores, se exportaron GGUF F16 y se cuantizaron a Q4_K_M. En la base reconvertida y los dos pilotos, los 96 pares F16/Q4 de NG1 dev coincidieron en los aciertos estrictos, aunque variaron los textos.

Se trasladaron los cambios de V10 al nativo reconvertido, a Curriculum completo y a su actualización al 50 %. Estos tres ensayos dieron WSP, Hybrid y Blend. Hybrid obtuvo 41/100 en el histórico frente a 42/100 de V10. Blend quedó en 39/100. Ninguna variante cumplió todos los criterios. Se [congeló la selección](../../next_lab/locked.json) antes de abrir las pruebas independientes.

## Validación y decisión

- **Capacidad intrínseca.** Hybrid reprodujo las [168 respuestas](../../next_lab/results/Hybrid-repeat.json) de desarrollo. En NG1 final logró 4/32 frente a 1/32 de V10 y 2/32 del original. Ganó dos casos de lectura de código y uno documental frente a V10. La [comparación pareada](../../next_lab/paired.json) dio p bilateral de 0,25. Los diez modelos terminaron en 0/12 en la prueba profesional estricta.
- **Rendimiento.** Hybrid promedió 412,1 tok/s en cinco pasadas sintéticas TG256. Con 3.709 tokens de entrada, las medianas del cliente fueron 292,9 tok/s y 11 tokens de salida. La copia de listas terminó prematuramente. Sigue sin demostrarse la meta de 200 tok/s sostenidos en respuestas largas correctas.
- **Asistencia documental.** En la [reunión sintética](../../next_lab/documents/reunion/acta.txt), el registro conservó 41 unidades. Las dos citas elegidas por Hybrid omitieron la decisión de cierre. La [portada revisada](../../next_lab/documents/reunion/notas.pdf) muestra las decisiones etiquetadas mediante una regla. La selección del modelo permanece intacta en el [JSON](../../next_lab/documents/reunion/notas.json). Esta corrección pertenece al renderizador.

El próximo estudio debe reservar nuevas familias de documentos y evaluar relaciones, orden, contradicciones y cierre antes de ampliar el corpus. NG1 final queda disponible para regresión. Los resultados actuales corresponden a una sola semilla de entrenamiento.

## Trazabilidad

El checkpoint experimental local `3a4f42e` corresponde al [cierre publicado 81ac6eb](https://github.com/theduodecim/testing_small_models_with_Weight-Space-Programming/commit/81ac6ebaeba411711fb369274fee0693cc46432e). La [selección publicada d10e943](https://github.com/theduodecim/testing_small_models_with_Weight-Space-Programming/commit/d10e94378bd72c9b8e84ce487f0e373a744ac852) conserva el árbol local `6522fb3`. Cada commit trasladado incluye su identificador de origen en `Local-commit`.

[Informe completo](../../next_lab/README.md) · [Comparación CSV](../../next_lab/evolution.csv) · [Panel local](../../next_lab/index.html) · [Hashes](../../next_lab/hashes.json) · [Inicio y reproducción](../../next_lab/RESUME.md) · [Índice](README.md)
