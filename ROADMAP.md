# Duodecim — roadmap de investigación

**Estado al 19 de diciembre de 2026.** El piloto [Next Generation](next_lab/README.md) terminó con cuatro controles y seis variantes. **WSP V10 sigue como referencia general.** Hybrid quedó congelado para investigación. Ningún candidato cumplió todos los criterios de promoción.

## Misión

Mejorar las capacidades intrínsecas de un modelo de lenguaje pequeño mediante WSP y una línea comparativa de especialización LoRA, sin aumentar parámetros, manteniendo la inferencia local y el objetivo de 200+ tokens/s. El agente amplía sus aplicaciones; no sustituye la investigación del modelo.

Referencia congelada: Duodecim-LFM-350M-WSP-v10, 354.483.968 parámetros, GGUF Q4_K_M de 229.312.224 bytes (229,31 MB / 218,69 MiB; llama-bench informa 216,41 MiB de tensores). GPU GTX 1660 Ti 6 GB. El control original permanece intacto.

## Evaluación internacional · 19 de diciembre de 2026

[Evidencia y fuentes](docs/progress/2026-12-19-international.md) · [Panel A–L](next_lab/index.html#international-J) · [Reanudación](next_lab/RESUME.md#evaluación-internacional)

En `main` quedaron el piloto NG1, SMTR v0.3 y los resultados completos de IFEval, SICK-R y GSM8K. La [bitácora de integración](docs/progress/README.md#integración-en-main) registra las ramas y los checkpoints.

IFEval no distingue de forma concluyente a V10 ni a Hybrid del Original. Hybrid obtiene una ventaja pequeña en SICK-R inglés (+0,00262 en ρ frente al Original). El agregado de Ai2 usa modelos base. No se asigna puesto internacional a los GGUF instruct ni se promueve al candidato.

GSM8K completo cambia de signo según la extracción. Hybrid suma siete aciertos estrictos y pierde 27 con extracción flexible frente al Original en las mismas 1.319 preguntas. No atribuir el cambio de formato a mejor razonamiento.

1. Separar cálculo y cumplimiento de formato en familias de problemas nuevas. Conservar los bancos públicos ya vistos para regresión.
2. Evaluar recuperación en español e inglés con el mismo catálogo, negativos y controles léxicos para los tres codificadores.
3. Validar el adaptador de llamada a funciones antes de BFCL. Mantener el enrutamiento, el rechazo y la ejecución controlada como mediciones del sistema.

## Líneas de trabajo

| Fase | Objetivo | Criterio de avance |
|---|---|---|
| 1 — actual | Comprensión, conservación de información, completitud y evolución general WSP | Evidencia reproducible con V0, V10 y candidatos; evaluar también aritmética, lógica, español e instrucciones |
| 2 | Instrucciones complejas y ejecución de tareas | Pruebas de selección de herramientas y de tareas multietapa, con resultados intrínsecos y asistidos separados |
| 3 | Internet | Búsqueda y lectura acotadas, fuentes identificables, validación de seguridad y fidelidad |
| 4 | Verificación | Cobertura de requisitos, consistencia factual y trazabilidad de fuentes; errores explícitos |
| 5 | Documentos profesionales | PDF completo, fiel a las notas, con comparación visual y semántica independiente |

La prioridad sigue siendo la fase 1. En la fase 5 hay un [prototipo asistido](next_lab/documents/ejemplo/notas.pdf) con trazabilidad de citas. Queda pendiente demostrar fidelidad y completitud en respuestas libres. RAG y navegación web siguen fuera de la evaluación intrínseca.

## Prioridad de esfuerzo propuesta

- 70%: investigación de pesos y capacidades generales.
- 20%: diagnóstico de inferencia, contexto y, si la evidencia lo requiere, asistencia mínima de memoria/procesamiento.
- 10%: pruebas de aplicación y validación del agente.

Estas prioridades son orientativas. La medición del modelo, la asistencia del agente y el renderizado se informan por separado.

## SMTR Lab v0.3 - Small Model Tool Routing

Experimental application research within phase 2.
General model improvement remains the primary research priority.

- [x] SMTR-01: Dynamic MCP discovery.
- [x] SMTR-02: Bilingual semantic ranking.
- [x] SMTR-03: Multi-vector ranking.
- [x] SMTR-04: Ensemble ranking.
- [x] SMTR-05: Semantic + Lexical ranking.
- [x] SMTR-06: Generalization benchmark.
- [x] SMTR-07: Initial confidence and rejection evaluation.
- [x] SMTR-08: Lexical-only baseline.
- [x] SMTR-09: Performance and latency benchmark (experimental closure; reproducibility pending).
- [x] SMTR-10: Argument extraction and schema validation (rule-based MVP).
- [x] SMTR-11: Controlled MCP execution (TuxGuitar MVP).
- [x] SMTR-12: Multi-MCP integration (two-server functional MVP; generalization remains limited).

Pending: dependency audit, portable server configuration, broader argument extraction and independent cross-domain rejection evaluation. [Architecture atlas](docs/architecture/index.html).

Completed experiments do not imply production readiness.
Rejection coverage and unsupported actions require further work.

Targets: 90% Top 1 on new independent datasets, reliable
abstention, measured latency and validated tool arguments.

[Session evidence](docs/progress/2026-12-19-smtr-lab.md)

## Next Generation · 18 y 19 de diciembre

[Bitácora](docs/progress/2026-12-19-next-generation.md) · [Criterios previos](next_lab/design.md) · [Comparación completa](next_lab/evolution.csv) · [Reproducción](next_lab/RESUME.md)

El piloto combinó destilación de respuestas de Qwen4, dos órdenes de entrenamiento LoRA y ediciones WSP. En HTTP, Hybrid obtuvo 41/100 en desarrollo y 36,11 % de cobertura S3 frente a 42/100 y 46,30 % de V10. Los 4/32 aciertos de Hybrid frente a 1/32 de V10 en NG1 final son insuficientes para promoverlo. Todos los modelos quedaron en 0/12 en los casos profesionales estrictos.

### Próximas decisiones

1. **Conservación y cierre.** Medir relaciones, orden, contradicciones y el motivo de finalización. Reservar nuevas familias de documentos antes de entrenar. Las baterías NG1 publicadas quedan para regresión.
2. **Fidelidad.** Contrastar instrucciones y mensajes efectivos de API y chat. Revisar a ciegas hechos, responsables, fechas y distinción entre propuesta y decisión. El registro de citas permite auditar el documento asistido.
3. **Validación.** Comparar con V10 y el control reconvertido en idénticas condiciones. Repetir con otras semillas antes de atribuir efectos al orden del entrenamiento. Postergar el aumento de datos hasta conservar lógica, variables y cobertura.
4. **Rendimiento.** Medir 200+ tok/s en respuestas largas correctas. Los 412,1 tok/s de Hybrid en TG256 son sintéticos. El cliente produjo medianas de solo 3 a 11 tokens de salida según la longitud de entrada.

## Evidencia histórica y límites

Sesión 2, V0 CLI: 35/100; V10: 43/100. Los ocho aciertos nuevos en desarrollo son cinco objetos JSON y tres respuestas en español. Aritmética 1/30 y lógica 21/30 permanecen iguales. Validación separada: 3/40 a 5/40; los dos aciertos nuevos son de formato JSON. Esto no demuestra mejora general del razonamiento. Dos pruebas de PDF con el modelo real generaron contenido insuficiente pese a crear archivos válidos.

Mantener separados: (A) cambios de pesos; (B) configuración de inferencia; (C) asistencia del agente; (D) calidad del renderizador. El éxito en C o D no cuenta como mejora en A.

## Sesión 4 — línea LoRA comparativa

La sesión 3 reportó nueve intervenciones (V13–V21) sin superar V10; V10 permanece congelado. Se autoriza explorar LoRA sobre el checkpoint nativo instruction-tuned del mismo LFM2.5-350M, manteniendo WSP como línea independiente. El protocolo histórico de sesión 3 sigue intacto: su prohibición de entrenamiento aplica únicamente a esa sesión. El objetivo es mejorar capacidades generales y conservación de información, no optimizar solo PDFs.

- [Protocolo LoRA](lora_lab/SESSION4_PROTOCOL.md)
- [Prompt Codex sesión 4](prompts/SESSION4.md)

El [intento inicial](SESSION4.md) quedó bloqueado. El [cierre del 15 de diciembre](lora_lab/PROGRESS_2026-12-15.md) documenta el entrenamiento, la fusión y el GGUF de LoRA V1. Mejoró la cobertura S3 y retrocedió en lógica. La referencia siguió siendo V10.

## Preparación de la sesión 5 · resúmenes fieles

Priorizar resúmenes útiles para documentos profesionales, conservación de hechos y ausencia de invenciones. Auditar la reproducibilidad API/chat y evaluar candidatos con pruebas nuevas antes de reentrenar. WSP V10 sigue como referencia; LoRA V1 es experimental.

La [propuesta del 15 de diciembre](docs/progress/2026-12-15-summary-quality.md) precede al piloto NG1. La escala 0,5 de Half y Blend corresponde al adaptador Curriculum. Sigue pendiente la comparación de escalas planteada para LoRA V1 y la revisión humana de resúmenes abiertos.

## Sesión 3 — referencia histórica

- [Protocolo experimental](wsp_lab/SESSION3_PROTOCOL.md)
- [Prompt completo para Codex](prompts/SESSION3.md)
- [Resultados de sesión 3](SESSION3.md)
- [Resultados de sesión 2](SESSION2.md)
- [Bitácora de ingeniería](docs/progress/README.md)

Los protocolos y las conclusiones de cada sesión se conservan en sus informes originales.

## Duodecim Studio

Plan maestro iniciado el 20 de diciembre de 2026. [Evidencia de la primera sesión](docs/progress/2026-12-20-studio.md) · [Guía del prototipo](apps/duodecim-studio/README.md).

1. **Music Lab básico · prototipo funcional en loopback.** Edición, historial, consulta de modelos, inspección MCP y exportación confirmada. First Contact es el control de regresión. Queda validar Tauri 2 en Windows y revisar el GP5 alternativo en TuxGuitar.
2. **Fragmentos y variaciones · propuesta.** Riffs, silencios, articulaciones, variaciones rítmicas y melódicas, acordes, progresiones y estribillos. Comparar versiones con procedencia explícita y medir por separado las propuestas del modelo, las reglas deterministas y la edición humana.
3. **Instrucciones largas · propuesta.** Descomponer y persistir planes con dependencias, seleccionar herramientas con SMTR, validar argumentos y ejecutar por pasos con confirmación, recuperación y verificación final. Registrar aciertos de selección, argumentos y resultado de extremo a extremo por separado.
4. **Asistente de composición · propuesta.** Integrar melodías, transiciones y estructuras en una sesión editable. Permitir aceptar, descartar y revisar cada propuesta antes de incorporarla a la obra.

WSP V10 sigue como referencia general y Hybrid como candidato experimental. SMTR v0.3 sigue siendo un MVP. Model Lab, Agent Lab y Document Lab quedan fuera de esta primera entrega.

### Actualización de Studio 0.2 · 20 de diciembre de 2026

- **Fase 1.** Compilación de escritorio Windows, inicio de Node, selección recordable de modelo, gestión de procesos propios, diagnóstico y modo sin IA. El entorno de investigación permanece separado del instalador.
- **Fase 2.** Editor y preescucha de hasta 16 compases, GP5 verificado, biblioteca por perfil, variaciones, transiciones y acompañamiento. Hay tres estrategias experimentales con salida restringida. Queda evaluar musicalidad, ergonomía, articulaciones, importación de GP5 y distribución fuera de este equipo.
- **Fases 3 y 4.** Se mantienen en diseño. El contrato de propuesta separa generación y aplicación. El planificador futuro deberá asociar cada modificación confirmada a la versión que el usuario revisó.

[Arquitectura](apps/duodecim-studio/ARCHITECTURE.md) · [Evidencia y límites](docs/progress/2026-12-20-studio-02.md).

### Cierre funcional de fase 2 · 0.2.1

El botón Generar fragmento aplica la propuesta validada directamente en Creativo. Las consultas libres se reservan para Experimental. Se verificó un riff de cuatro compases con Hybrid y la construcción por reglas, incluyendo reproducción y exportación. El alcance pendiente de evaluación musical y distribución se mantiene.

### Studio 0.2.2 · Fase 2 · 20 de diciembre de 2026

Se incorporaron patrones de duración, silencios, articulación, alternancia de cuerdas, repetición y progresiones explícitas a la generación de fragmentos. [Comparación A/B/C y límites](docs/progress/2026-12-20-studio-022.md). La planificación autónoma de la fase 3 queda pendiente.

### Studio 0.2.3 · 21 de diciembre de 2026

Se verificaron exportación y apertura conjuntas, selector nativo, limpieza de temporales y nuevas reglas de fraseo. Primer paso hacia fase 3 con clasificación consultiva, recuperación opcional, plan acotado y diagnóstico. [Resultados y reproducción](docs/progress/2026-12-21-studio-023.md). Pendientes la escucha humana, ampliar el conjunto semántico con ejemplos independientes, verificar conexiones reales con perfiles autorizados y diseñar planes persistentes con confirmaciones por versión. Se conserva generación rápida por defecto.

El 22 de diciembre se verificaron generación remota y exportación GP5 con FreeLLMAPI. [Resultados y límites](docs/progress/2026-12-21-studio-023.md#remoto-2026-12-22). Sigue pendiente la verificación con otros proveedores y con Tavily real.

### Musical RAG v1 · 22 de diciembre de 2026

[Módulo RAG y almacenamiento privado](RAG/README.md) · [Inventario, índice local y piloto A–E](RAG/docs/2026-12-22-musical-rag.md). Pendientes la escucha ciega de los GP5, revisión de diferencias entre importadores y calibración independiente del ranking. Evaluar por separado el efecto del contexto sobre la propuesta y el del arreglo sobre los compases finales. Se mantienen los pesos congelados.

### Musical RAG v1.1 · 22 de diciembre de 2026

[Ensayo remoto](RAG/docs/v11-investigacion.md) y [siguiente fase](RAG/docs/v11-fase2.md). Evaluar repetición entre consignas, robustez de notación y preferencia ciega antes de integrar la planificación. Sin cambios en el motor de Studio.

### Studio · G experimental · 22 de diciembre de 2026

[Integración opcional de G](RAG/docs/2026-12-22-studio-g.md) con Remoto, Musical RAG, editor y exportación GP5. Siguen pendientes la evaluación ciega y la robustez de la notación antes de considerar un cambio del motor predeterminado.

## Duodecim Agent Lab · 23 de diciembre de 2026

Prueba de concepto independiente con Laya multilingüe para decidir y revisar, Hybrid para generar argumentos y respuestas, y consultas de solo lectura a PokéAPI. Queda evaluar abstención y errores de red con casos independientes y más herramientas antes de ampliar el alcance. [Reproducción y resultados](apps/duodecim-agent-lab/README.md).

## OpenDots Desktop

La Preview 0.3.2 detecta Docker Desktop instalado por usuario.

La Preview 0.3.1 integra [OpenBot con Docker local](apps/opendots-desktop/OPENBOT.md) y permisos del reloj por Dot.

La Preview 0.3.0 recupera las aprobaciones MCP y la revisión de páginas en SQLite. [Integraciones opcionales](apps/opendots-desktop/README.md#integraciones-opcionales) explica cómo conectar voz, OpenBot, Composio e Intelligence.

La Preview 0.2.9 orienta al Dot para investigar objetivos con varias fuentes y distinguir enlaces ya vistos en el chat.

La Preview 0.2.8 calcula en el chat local un resumen de indicadores de captación pegados desde Excel mediante `/embudo`.

La Preview 0.2.7 conecta el reloj de tareas al historial SQLite y al ejecutor local del Dot.

La Preview 0.2.6 usa limpieza nativa para el motor incluido y prueba el asistente de desinstalación en Windows.

La Preview 0.2.5 permite pedir respuestas diferidas en el chat local. SQLite conserva el resultado preparado hasta la entrega.

La Preview 0.2.4 agrega compatibilidad con proveedores que rechazan resultados de herramientas y diagnósticos por etapa.

La Preview 0.2.3 evita el listado por archivo al eliminar el motor incluido. La CI comprueba la conservación de SQLite y preferencias tras desinstalar.

La Fase 3.1 confirmó la apertura de la interfaz original en WebView2, el arranque desde la instalación guardada y la persistencia del tema. La recuperación del servidor se probó con un proceso sintético. La Fase 4 incorpora perfiles persistentes, DPAPI, pruebas de conexión y cambio de perfil. La Fase 5 verificó el gateway restringido, una lectura con el DotAgent aislado y embeddings con el mismo Hybrid. Una prueba controlada confirmó la autenticación entre el gateway y Hybrid en `8093`. El piloto optativo guarda las conversaciones en SQLite y usa el runtime SSE de CopilotKit. El Dot original completó una lectura autorizada con Hybrid + Laya desde WebView2. Cerrar el ejecutable detuvo los procesos propios y liberó las escuchas. La Fase 5 fue aprobada. La Fase 6 incorpora la bandeja de Windows, preferencias y recuperación de servicios. Su aceptación queda pendiente antes de iniciar la Fase 7. [Experiencia de escritorio Windows](docs/progress/2026-12-29-opendots-desktop-phase6.md) · [Piloto de hilos locales y validación gráfica](docs/progress/2026-12-28-opendots-desktop-phase5-local-threads.md) · [Resultados de Fase 5](docs/progress/2026-12-28-opendots-desktop-phase5.md) · [Seguimiento de Fase 5](docs/progress/2026-12-28-opendots-desktop-phase5-followup.md) · [Validación gráfica](docs/progress/2026-12-28-opendots-desktop-phase31.md) · [Plan de OpenDots Desktop](apps/opendots-desktop/ARCHITECTURE.md#fases-siguientes).

La Preview de Windows x64 se empaquetó con NSIS. La actualización de la versión instalada corrigió el enrutamiento de herramientas y verificó búsqueda pública, lectura y persistencia local con Hybrid + Laya. La recuperación semántica reutiliza los embeddings del servidor de chat y conserva la limitación observada con una paráfrasis. [Evidencia de la Preview](docs/progress/2026-12-29-opendots-desktop-preview-update.md).

La [fase 1 de distribución](docs/progress/2026-12-31-opendots-distribution.md) separa la compilación de la Preview de la verificación de recursos autónomos. La integración queda pendiente de sincronizar el backend modificado y confirmar sus dependencias de producción.

La [fase 2 de distribución](docs/progress/2026-12-31-opendots-managed.md) utiliza la revisión oficial fijada y el parche conservado en GitHub. Siguen pendientes la distribución de los runtimes de inferencia opcionales y la validación de actualizaciones desde la Preview anterior.

[Distribución y seguimiento diario](docs/progress/2026-12-31-opendots-validation.md) cubre el ensayo de actualización y lectura entre sesiones. Quedan pendientes la evaluación con inferencia real y las integraciones de planillas.

Preview 0.3.2 · El chat muestra las acciones de computadora antes de la respuesta, permite plegarlas y admite tablas GFM. El panel muestra los 30 eventos más recientes primero. Pendiente de validación visual en Windows.
