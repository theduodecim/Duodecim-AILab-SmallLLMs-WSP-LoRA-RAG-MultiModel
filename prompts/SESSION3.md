# Codex — Session 3: evolución general de Duodecim

Continúa la investigación WSP del repositorio actual. Lee ROADMAP.md y wsp_lab/SESSION3_PROTOCOL.md completos: constituyen las instrucciones operativas de esta sesión. Lee README.md, SESSION2.md, WSP_PROGRESS.md, wsp_lab/frozen.json, recetas, scripts de evaluación y docs/progress/2026-12-14-wsp-nano-agent.md antes de intervenir.

**Prioridad: mejorar el modelo, no convertirlo exclusivamente en un generador de PDFs.** Conserva la mejora general de aritmética, lógica, español e instrucciones; añade comprensión, conservación de información y completitud como nuevos ejes de evaluación.

Trabaja con los GGUF locales V0 y Duodecim-LFM-350M-WSP-v10. No descargues otro modelo, no aumentes parámetros ni tamaño, no uses otro LLM durante la ejecución del agente. Objetivo: >=200 tok/s en GTX 1660 Ti. Mantén el original, V10, v1-v12, hashes, datasets y resultados intactos.

Primero diagnostica por qué V10 produjo solo 40 tokens en una prueba de PDF y omitió casi todo el contenido. Contrasta V0/V10, generación libre/restringida, contexto, presupuesto de salida y terminación. No confundas una salida sintácticamente válida con una respuesta completa.

Construye y congela el benchmark general adicional descrito en el protocolo. Continúa con hasta 10 intervenciones WSP fundamentadas, reversibles y medidas frente a controles. Conserva los benchmarks anteriores y las evaluaciones independientes fuera de la selección de pesos.

Distribución orientativa: 70% investigación intrínseca, 20% contexto/diagnóstico y asistencia mínima si hace falta, 10% pruebas de aplicaciones. Memoria y fragmentación son complementos medidos por separado, no mejoras de inteligencia intrínseca. No construyas Internet ni Document Engine V2 en esta sesión.

Trabaja autónomamente; ante un bloqueo registra evidencia y continúa por una vía válida dentro del presupuesto. No simules resultados ni fuerces una mejora. Si no hay progreso reproducible, detén la línea de intervención y documenta límites y alternativas, sin cambiar de técnica sin autorización.

Al cerrar, entrega resultados comparativos, casos completos, recetas y hashes, métricas de velocidad, dashboard, SESSION3.md y bitácora. Usa una rama research/session3-* y commits incrementales. No sobrescribas trabajo local ni publiques pesos o datos privados. No avances a la fase siguiente sin revisión de los resultados.

Comienza verificando estado Git y modelos locales. Ejecuta el diagnóstico y las evaluaciones reales, no te limites a redactar un plan.
