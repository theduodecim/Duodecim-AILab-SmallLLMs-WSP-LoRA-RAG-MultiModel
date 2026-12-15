# Duodecim — roadmap de investigación

Estado: sesiones 3 y 4 documentadas; LoRA V1 entrenado, exportado y evaluado localmente, no promovido. Preparación de sesión 5.

## Misión

Mejorar las capacidades intrínsecas de un modelo de lenguaje pequeño mediante WSP y una línea comparativa de especialización LoRA, sin aumentar parámetros, manteniendo la inferencia local y el objetivo de 200+ tokens/s. El agente amplía sus aplicaciones; no sustituye la investigación del modelo.

Referencia congelada: Duodecim-LFM-350M-WSP-v10, 354.483.968 parámetros, GGUF Q4_K_M de 229.312.224 bytes (229,31 MB / 218,69 MiB; llama-bench informa 216,41 MiB de tensores). GPU GTX 1660 Ti 6 GB. El control original permanece intacto.

## Líneas de trabajo

| Fase | Objetivo | Criterio de avance |
|---|---|---|
| 1 — actual | Comprensión, conservación de información, completitud y evolución general WSP | Evidencia reproducible con V0, V10 y candidatos; evaluar también aritmética, lógica, español e instrucciones |
| 2 | Instrucciones complejas y ejecución de tareas | Pruebas de selección de herramientas y de tareas multietapa, con resultados intrínsecos y asistidos separados |
| 3 | Internet | Búsqueda y lectura acotadas, fuentes identificables, validación de seguridad y fidelidad |
| 4 | Verificación | Cobertura de requisitos, consistencia factual y trazabilidad de fuentes; errores explícitos |
| 5 | Documentos profesionales | PDF completo, fiel a las notas, con comparación visual y semántica independiente |

La verificación es transversal, desde fase 1. Las fases posteriores no son una orden de implementación para sesión 3. Si WSP no mejora suficientemente, registrar el límite y revisar la estrategia con el propietario antes de cambiar la técnica o descargar otro modelo.

## Prioridad de esfuerzo propuesta

- 70%: investigación de pesos y capacidades generales.
- 20%: diagnóstico de inferencia, contexto y, si la evidencia lo requiere, asistencia mínima de memoria/procesamiento.
- 10%: pruebas de aplicación y validación del agente.

Son prioridades orientativas, no resultados ni cuotas rígidas. No dedicar sesión 3 a rediseñar PDFs o construir navegación web.

## Evidencia y límites

V0 CLI: 35/100; V10: 43/100. Los ocho aciertos nuevos en desarrollo son cinco objetos JSON y tres respuestas en español. Aritmética 1/30 y lógica 21/30 permanecen iguales. Validación separada: 3/40 a 5/40; los dos aciertos nuevos son de formato JSON. Esto no demuestra mejora general del razonamiento. Dos pruebas de PDF con el modelo real generaron contenido insuficiente pese a crear archivos válidos.

Mantener separados: (A) cambios de pesos; (B) configuración de inferencia; (C) asistencia del agente; (D) calidad del renderizador. El éxito en C o D no cuenta como mejora en A.

## Sesión 4 — línea LoRA comparativa

La sesión 3 reportó nueve intervenciones (V13–V21) sin superar V10; V10 permanece congelado. Se autoriza explorar LoRA sobre el checkpoint nativo instruction-tuned del mismo LFM2.5-350M, manteniendo WSP como línea independiente. El protocolo histórico de sesión 3 sigue intacto: su prohibición de entrenamiento aplica únicamente a esa sesión. El objetivo es mejorar capacidades generales y conservación de información, no optimizar solo PDFs.

- [Protocolo LoRA](lora_lab/SESSION4_PROTOCOL.md)
- [Prompt Codex sesión 4](prompts/SESSION4.md)

RAG, Internet y PDF siguen pendientes. No reemplazar V10 sin evidencia comparativa y validación nueva.

## Sesión 5 — preparación: resúmenes fieles

Priorizar resúmenes útiles para documentos profesionales, conservación de hechos y ausencia de invenciones. Auditar la reproducibilidad API/chat y evaluar candidatos con pruebas nuevas antes de reentrenar. WSP V10 sigue como referencia; LoRA V1 es experimental. [Evidencia manual y propuesta de investigación](docs/progress/2026-12-15-summary-quality.md).

## Sesión 3 — referencia histórica

- [Protocolo experimental](wsp_lab/SESSION3_PROTOCOL.md)
- [Prompt completo para Codex](prompts/SESSION3.md)
- [Resultados históricos](SESSION2.md)
- [Bitácora de ingeniería](docs/progress/README.md)

No se modifican los benchmarks históricos, variantes congeladas, resultados ni motores en este cambio de planificación.
