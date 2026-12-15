# Session 3 — protocolo experimental

Estado: propuesta previa a ejecución. Los umbrales siguientes son objetivos de ingeniería, no resultados.

## 0. Integridad y línea base

Recuperar el estado local y los commits publicados sin reset, force-push, borrado ni sobrescritura. Verificar hashes de V0, V10, motor, datasets y recetas. Consultar frozen.json, SESSION2.md y WSP_PROGRESS.md. Si el checkpoint local b36751c no existe, reconstruir desde las recetas y el historial verificado disponible; no asumir que se puede recuperar desde GitHub. Usar los modelos ya instalados. No descargar otro GGUF.

Control contemporáneo: V0 original y V10 congelado. Mantener las mismas condiciones en comparaciones de pesos. Reutilizar el evaluador histórico y sus 100 casos intactos. Los holdout históricos y validation.json son datos conocidos; no usarlos para seleccionar parches ni denominarlos pruebas ciegas nuevas.

## 1. Diagnóstico de completitud

Reproducir los dos fallos documentales registrados en docs/progress/2026-12-14-wsp-nano-agent.md con entradas sintéticas y explícitas. Comparar texto libre, formato estructurado y JSON restringido con el mismo contenido. Inspeccionar salida cruda antes del renderizado, tokens reales, contexto disponible, plantilla Jinja, finish_reason, EOS/EOT y errores de parser. Un finish_reason stop no prueba que se completó la tarea.

Controlar una variable por vez: configuración original de 2048 tokens de contexto; 4096 y 8192 si caben en VRAM; límites de salida compatibles con entrada + plantilla; gramática y formato; sampling. Registrar configuración y hashes. No asumir que aumentar contexto mejora comprensión. No bloquear EOS indiscriminadamente ni imponer una longitud mínima como sustituto de cobertura.

Separar velocidad de prefill, generación, latencia total y VRAM. No ejecutar cargas concurrentes durante benchmarks.

## 2. Batería general nueva

Crear un conjunto de desarrollo adicional de al menos 30 tareas, con datos sintéticos, variados y respuestas verificables. Debe cubrir, de forma equilibrada:

- Retención de hechos distribuidos al principio, medio y final de una entrada; posiciones y longitudes controladas.
- Conservación de variables, cantidades, nombres y relaciones; distinguir copia literal de comprensión.
- Transformaciones y seguimiento de múltiples restricciones, incluyendo negaciones, español y tareas no documentales.
- Síntesis y organización sin omitir requisitos; distinguir hechos críticos de información secundaria.
- Completitud de respuestas largas cuando sea necesaria, sin premiar longitud por sí misma.
- Estructuras JSON, Markdown y texto libre, con exactitud semántica separada de validez sintáctica.

Definir para cada caso hechos o requisitos atómicos, respuesta esperada o reglas comprobables y condiciones de fallo (contradicciones, invenciones, omisiones). Medir cobertura factual, requisitos satisfechos, exactitud, contradicciones y validez de formato por separado. Para tareas abiertas utilizar rúbrica explícita y revisión humana documentada, no atribuir exactitud a coincidencias de palabras. No usar otro modelo durante inferencia ni como fuente oculta de respuestas. Registrar respuestas completas.

Fijar el conjunto de desarrollo, reglas de puntuación y selección antes de buscar pesos. Añadir una evaluación independiente de al menos 20 tareas nuevas tras congelar el candidato, preferiblemente redactadas por un evaluador separado; si las redacta el mismo investigador, declararlo. No reutilizar plantillas con simples cambios de nombres o números entre conjuntos. No ajustar pesos usando esta evaluación final.

## 3. Intervenciones WSP

Presupuesto máximo de 10 nuevas intervenciones fundamentadas (no obligatorio agotarlo). Cada intervención declara hipótesis, mecanismo, tensor, dosis, padre, control y criterio de descarte antes de ejecutarse. Explorar atención, embeddings, convoluciones, MLP y terminación solo con evidencia. Conservar número de parámetros, arquitectura, formato, cuantización y tamaño aproximadamente idénticos. Nunca modificar el original. No usar LoRA, fine-tuning, destilación ni descenso de gradiente en esta sesión. No codificar respuestas en pesos, prompts especiales o evaluador.

Para cada variante guardar receta, hashes, pesos efectivos cambiados, resultado histórico por categoría, métrica nueva por categoría, salidas y velocidad. Conservar variantes negativas. Reutilizar experiment.py y scripts existentes cuando sea posible; no sobreescribir nombres/recetas de v1-v12.

## 4. Selección y criterios de avance

Antes de ejecutar intervenciones fijar ranking y tolerancias. Referencia de promoción: V10, 43/100 (mat 1/30, lógica 21/30, instrucciones 10/20, español 11/20). Proponer para promoción una variante que mantenga o mejore el total y no reduzca ninguna de las cuatro categorías respecto de V10, muestre ganancia semántica en la batería nueva y conserve objetivo de velocidad. Si no existe, informar candidatos exploratorios por separado; no proclamar un ganador. Objetivo inicial de ingeniería para batería nueva: +10 puntos porcentuales de cobertura de requisitos frente a V10 y no aumentar contradicciones, con confirmación en tareas independientes. Este umbral es una decisión de protocolo, no evidencia ni significancia estadística. Mostrar aciertos/total, casos ganados/perdidos, dispersión y limitaciones de muestra.

Medir tg256 comparable y generaciones correctas sostenidas con salida suficiente (por ejemplo >=256 tokens cuando la tarea lo requiere). Objetivo >=200 tok/s; no mezclar generación con latencia total ni afirmar aceleración sin controlar variabilidad.

## 5. Asistencia del runtime (secundaria)

Solo si la línea base identifica necesidad, realizar una prueba separada de contexto, almacenamiento exacto de fuentes y procesamiento por fragmentos con el mismo modelo. Preferir prueba pequeña a construir un sistema completo. Mantener información original y referencias; no inventar datos ni completar respuestas con otro LLM. Medir número de inferencias, latencia, consumo y cobertura. Usar modo sin herramientas ni routing asistido para la evaluación intrínseca. Un aumento por contexto, memoria o fragmentación no se atribuye a WSP.

No implementar Internet ni rediseñar PDFs en esta sesión. Un PDF sencillo con datos sintéticos puede ser una prueba de aceptación secundaria: verificar que todo contenido solicitado esté presente antes de renderizar.

## 6. Cierre

Si no hay avance semántico reproducible con el presupuesto, detener esa línea, documentar resultados negativos y presentar alternativas al propietario. No descargar ni cambiar el modelo sin su autorización. Entregar SESSION3.md (resultados, no este plan), nueva entrada de progreso, datos de evaluación, recetas, dashboard actualizado y commits incrementales en rama research/session3-*; no publicar pesos, corpus privado o credenciales. Si no se puede ejecutar localmente una prueba, registrar el bloqueo y distinguir tests con mocks de evidencia real.
