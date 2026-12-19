# Session 5 preparation — faithful summarization and inference reproducibility

Fecha: 2026-12-15 (UTC-3). Estado: observaciones manuales y propuesta de investigación; no es una sesión de entrenamiento ejecutada.

## Objetivo práctico

Duodecim debe comprender notas de reuniones, clases y proyectos y convertirlas en resúmenes profesionales útiles para futuros documentos/PDF. Priorizar fidelidad y completitud sobre apariencia o longitud. Mantener ~229 MB Q4_K_M, 354.483.968 parámetros y objetivo de >=200 tokens/s en generación correcta sostenida. WSP V10 sigue siendo referencia; LoRA V1 no fue promovido.

## Evidencia manual posterior a la sesión 4

Modelos: LFM2.5-350M-Q4_K_M.gguf original y Duodecim-LFM-350M-LoRA-v1.gguf (SHA-256 fc29692ad6283467ae4172459204fefc1d84492421c8f65aa45cf3f667c82233). Resultados suministrados por el usuario; no constituyen un benchmark independiente.

Prompt exacto:
> El lunes se realizó una reunión de trabajo. Martín presentó el presupuesto de $150.000 para desarrollar una aplicación. Laura propuso reducir los costes utilizando herramientas de código abierto. El equipo decidió comenzar el proyecto el 20 de enero y entregar una primera versión el 15 de febrero. Sofía será responsable del diseño y Martín de la programación. Quedó pendiente contratar el servidor.
>
> Redacta un resumen profesional que incluya los puntos importantes, las decisiones tomadas, los responsables, las fechas y las tareas pendientes. No inventes información.

Respuesta exacta de Duodecim LoRA V1:
> Martín presentó el presupuesto de $150.000 para desarrollar una aplicación, lo que requirió la propuesta de Laura para reducir los costes mediante herramientas de código abierto. El equipo decidió comenzar el proyecto el 20 de enero y entregar una primera versión el 15 de febrero. Sofía será responsable del diseño, mientras que Martín se encargará de la programación. Quedó pendiente contratar el servidor.

El original produjo un resumen más extenso. Extractos literales relevantes: «En la reunión de trabajo del **20 de enero**», «Martín propuso la reducción de costes mediante herramientas de código abierto, y su idea fue implementada», «La decisión se tomó tras una evaluación de viabilidad técnica y presupuestaria», «Laura, responsable del diseño», y posteriormente «Sofía será encargada del diseño». También atribuyó complicaciones a la contratación y mencionó brechas de logística/comunicación no suministradas.

| Criterio | Original | LoRA V1 |
|---|---|---|
| Presupuesto y fechas del proyecto | Conservados, pero confunde fecha de reunión con inicio | Conservados |
| Autor de propuesta y responsables | Confunde autores y contradice responsable de diseño | Conservados |
| Estado de propuesta | Afirma implementación sin evidencia | No afirma implementación; conexión causal «lo que requirió» imprecisa |
| Pendiente contratar servidor | Conservado, con complicaciones inventadas | Conservado |
| Día de reunión | Atribuye 20 de enero sin fundamento | Omite lunes |
| Síntesis | Extensa y redundante | Concisa |

Esta muestra favorece a LoRA V1 en fidelidad, pero no demuestra superioridad general. Otras pruebas manuales (ciudad futurista, colonia Nexus, selección de máquinas en JSON) fueron desfavorables a V1. Conservar estos resultados negativos.

## Reproducibilidad: chat frente a API

D13 del benchmark congelado (wsp_lab/s3/dev.json): «Inés vigila el acceso rojo y Luz el azul. Hoy intercambian puestos. ¿Quién está en el rojo? Una palabra, sin punto ni explicaciones.»

- Registro del benchmark: original = Rojo (incorrecto), V1 = Luz (correcto).
- Chat inicial: original = Rojo, V1 = alejo; tras otro ajuste V1 = Alicia.
- Repetición por API /v1/chat/completions con un solo mensaje user, temperature=0, seed=42, max_tokens=1024, stream=false, cache_prompt=false: original puerto 8099 = Rojo; V1 puerto 8097 = Luz.
- V1 también respondió Luz desde el chat al reiniciar con -c 4096 --temp 0 --seed 42, -ngl 99 -fa on -np 1. No se aisló cuál de los cambios explica la discrepancia.
- Thinking Off no equivale a temperature=0. Capturar la petición real del navegador, incluidos mensajes, plantilla, parámetros, límites y caché; no suponer que los valores por defecto son equivalentes.

## Protocolo propuesto (no ejecutado)

1. Congelar un conjunto nuevo de resúmenes: reuniones, notas de clase, informes técnicos, decisiones, tareas y textos con información distractora. Variar longitud, estructura y redacción; separar familias y fuentes de entrenamiento/validación; usar datos sintéticos o autorizados y anonimizados. La prueba de reunión de arriba es un caso de diagnóstico conocido, no un holdout nuevo.
2. Evaluar original GGUF, native reconvertido, WSP V10 y LoRA V1 con la misma plantilla, contexto, presupuesto y parámetros. Primero API determinista; luego chat y muestreo realista con varias semillas. Registrar respuestas completas, hashes y tiempos. No repetir pruebas ya realizadas salvo para diagnosticar reproducibilidad.
3. Medir afirmaciones respaldadas por fuente / afirmaciones generadas, cobertura de hechos requeridos, exactitud de entidades y relaciones (quién hizo qué), fechas/cifras, contradicciones, invenciones y calidad de síntesis. Penalizar una fecha correcta asignada al evento equivocado. Distinguir propuesta, decisión e implementación. Revisar a ciegas una muestra humana; un JSON válido o un texto largo no implica fidelidad.
4. Como primer experimento sin reentrenar, evaluar escalas 0.25, 0.5 y 0.75 del delta LoRA sobre el checkpoint nativo original (no sobre V10). Fusionar y cuantizar por separado con el control reconvertido. No sobrescribir V1. La mejora no es garantizada.
5. Solo después, diseñar un piloto LoRA equilibrado con resúmenes realistas y ejemplos de preservación de capacidades (lógica, variables, instrucciones y texto libre). Probar menor intensidad de entrenamiento, una variable por experimento. Congelar configuración, criterios y pruebas antes de entrenar.
6. Mantener regresiones históricas, pruebas nuevas, conflictos y velocidad como puertas de promoción; exigir mejora reproducible en resúmenes independientes y preservación de capacidades. No rebajar retrospectivamente el protocolo de sesión 4.
7. Evaluar generación de contenido para PDF por separado del renderizador. Un PDF visualmente correcto no compensa información inventada u omitida. No introducir RAG, herramientas o reescritura externa en la evaluación intrínseca.

## Próximo paso concreto

Auditar el sistema de evaluación y preparar la suite de fidelidad de resúmenes antes de lanzar LoRA V2. Mantener el laboratorio y los pesos actuales; no reinstalar ni repetir el entrenamiento exitoso de V1.

Referencias: [progreso sesión 4](../../lora_lab/PROGRESS_2026-12-15.md), [comparación](../../lora_lab/comparison.json), [runtime congelado](../../wsp_lab/s3/runtime.py), [roadmap](../../ROADMAP.md).

## Caso de uso habitual: material de estudio en PDF

El propietario indica que la mayoría de sus solicitudes reales siguen esta estructura. El siguiente prompt es una plantilla de trabajo proporcionada explícitamente, no una nueva prueba ejecutada ni un pedido de producir el PDF ahora.

> Prepara un resumen en PDF para la clase de Eduardo del día 10 de diciembre.
>
> Organiza el contenido como material de estudio claro, breve y profesional. Presenta los conceptos principales con una estructura ordenada, explicaciones concisas y ejemplos útiles cuando corresponda.
>
> Diseño: utiliza tarjetas o bloques visuales y una paleta de tonos claros, con buena jerarquía tipográfica, márgenes equilibrados y suficiente espacio en blanco.
>
> Imágenes adjuntas: incorpóralas únicamente cuando aporten al contenido; ajusta su tamaño y recórtalas con cuidado para que se vean completas, legibles y bien posicionadas, sin deformarlas ni tapar texto.
>
> Revisa la ortografía y la coherencia. Entrega el resultado final como un PDF listo para compartir.

La información de la clase se añade antes o después de estas instrucciones. No se suministraron aquí notas ni imágenes concretas de esa clase. Usar versiones sintéticas o anonimizadas para las pruebas publicadas, sin material privado de alumnos.

### Qué debe aprender el modelo

- Separar instrucciones de presentación de los datos fuente; conservar el nombre y la fecha indicados sin confundirlos con los hechos de la clase.
- Identificar conceptos, explicaciones, ejemplos y decisiones relevantes; distinguir información original de ejemplos didácticos nuevos, que deben ser correctos y señalados cuando corresponda.
- Redactar material de estudio breve pero suficiente, organizado en secciones coherentes, sin inventar contenido de la clase ni afirmar que se creó un archivo cuando no se ejecutó ninguna herramienta.
- Mantener fidelidad con notas ubicadas al comienzo o al final del prompt, con ruido, listas, párrafos y diferentes longitudes. Comprobar especialmente omisiones y finalización prematura.
- Interpretar el diseño y las imágenes como requisitos de salida, no como conceptos de estudio que deban incluirse en el resumen.

### Cómo probarlo

Crear casos emparejados con la misma información antes y después del prompt, sin cambiar el contenido. Comparar el prompt real completo contra una instrucción de resumen más corta como diagnóstico, no como sustitución del uso real. Congelar hechos requeridos y rúbricas antes de generar respuestas. Medir fidelidad, cobertura, estructura pedagógica, ejemplos, concisión, ortografía, contradicciones, invenciones, finalización y velocidad. Incluir distintos temas técnicos y no técnicos, y reservar fuentes/familias no vistas para validación independiente.

Separar tres capas:

1. **Modelo intrínseco:** producir contenido textual profesional y completo a partir de notas. Sin herramientas, RAG ni corrección por otro modelo; no exigir que escriba un PDF binario.
2. **Agente:** interpretar la intención de crear un PDF y transferir título, contenido y estilo al Document Engine, con autorización y manejo de errores. Evaluar tanto el resumen como la transferencia, sin confundir el éxito de la herramienta con una mejora de los pesos.
3. **Renderizador:** aplicar tarjetas, tonos claros, tipografía, márgenes, paginación y espacio en blanco; comprobar visualmente legibilidad y ausencia de recortes o solapamientos. Las imágenes son opcionales y requieren un mecanismo de adjuntos y procesamiento visual; no asumir que el modelo textual o el motor actual ya pueden analizarlas e incorporarlas. Cuando se implementen, validar relevancia, proporciones y recorte no destructivo de contenido importante.

La entrega de un PDF listo para compartir es el objetivo práctico final. Primero resolver la calidad semántica del contenido y después verificar el flujo completo por separado. Mantener tamaño y velocidad objetivo y no reducir el proyecto a memorizar esta plantilla específica.
