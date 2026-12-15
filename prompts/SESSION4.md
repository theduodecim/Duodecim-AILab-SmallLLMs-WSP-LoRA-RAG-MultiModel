# Duodecim Model — Session 4: LoRA vs WSP

Continúa la investigación desde el trabajo local de sesión 3. Lee ROADMAP.md y lora_lab/SESSION4_PROTOCOL.md completos, además de SESSION2.md, WSP_PROGRESS.md, el protocolo y resultados locales de sesión 3. Recupera el bundle wsp-session3.bundle y checkpoint 0bcbbce si existen; preserva todos los cambios locales y variantes V0–V21. No asumas que esos archivos están en origin/main.

Objetivo: comprobar si SFT con LoRA mejora la inteligencia práctica, comprensión, conservación de información, instrucciones múltiples y completitud frente a nuestro mejor modelo WSP V10, sin perder razonamiento, español, aritmética, velocidad ni tamaño final.

Esta es una línea experimental independiente de WSP. Puedes descargar únicamente el checkpoint nativo oficial instruction-tuned LiquidAI/LFM2.5-350M y dependencias necesarias si faltan, previa comprobación de espacio, licencia y compatibilidad. No descargues otro modelo ni uses servicios de pago. No entrenes directamente V10 GGUF por suposición ni sobrescribas los modelos existentes.

Trabaja localmente con GTX 1660 Ti de 6 GB. Primero prueba compatibilidad y un entrenamiento mínimo real; luego prepara datos sintéticos variados y verificables, sin contaminación de benchmarks ni información privada. Ejecuta hasta dos entrenamientos piloto fundamentados según el protocolo, fusiona el adaptador y exporta Q4_K_M si es viable. Compara V0, V10 y LoRA con controles equivalentes y evaluación independiente, incluyendo cobertura, completitud, regresiones, tamaño real y velocidad.

El objetivo de despliegue es aproximadamente 229 MB, 354,48 millones de parámetros y 200+ tokens/s. No confundas la memoria requerida para entrenar con el tamaño final. No declares mejora solo porque baja la pérdida de entrenamiento.

No implementes RAG, Internet, ni rediseñes PDFs. Conserva V10 como modelo por defecto hasta demostrar una mejora reproducible. Documenta bloqueos y resultados negativos; si no se puede entrenar o exportar, no inventes resultados.

Entrega scripts, manifiestos, métricas, SESSION4.md, dashboard y commits en rama research/session4-lora. Sigue el protocolo detallado y ejecuta el trabajo real, no solamente una planificación. 
