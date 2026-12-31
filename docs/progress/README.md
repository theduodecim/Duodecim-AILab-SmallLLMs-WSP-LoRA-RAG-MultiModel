# Engineering progress log

Bitácora cronológica de ingeniería e investigación. Cada entrada registra evidencia, decisiones, resultados negativos y próximos pasos. No sustituye los benchmarks originales ni los archivos locales.

| Fecha (UTC-3) | Registro |
|---|---|
| 2026-12-14 | [WSP, Nano Agent y Document Engine](2026-12-14-wsp-nano-agent.md) |
| 2026-12-14 | [Session 3 - WSP](2026-12-14-session3.md) |
| 2026-12-14 | [Session 4 - Initial LoRA attempt](2026-12-14-session4.md) |
| 2026-12-15 | [Session 4 - Completed LoRA training](../../lora_lab/PROGRESS_2026-12-15.md) |
| 2026-12-15 | [Preparación sesión 5: resúmenes fieles y reproducibilidad](2026-12-15-summary-quality.md) |
| 2026-12-19 | [Next Generation · destilación local, WSP y validación independiente](2026-12-19-next-generation.md) |
| 2026-12-19 | [SMTR Lab v0.1 - MCP tool routing](2026-12-19-smtr-lab.md) |
| 2026-12-19 | [Evaluación internacional · IFEval, SICK-R, GSM8K y cohortes publicadas](2026-12-19-international.md) |
| 2026-12-20 | [Duodecim Studio · Music Lab](2026-12-20-studio.md) |
| 2026-12-20 | [Studio · escritorio, editor y generación](2026-12-20-studio-02.md) |
| 2026-12-23 | [Agent Lab · Hybrid, Laya Open y PokéAPI](2026-12-23-agent-lab.md) |
| 2026-12-27 | [OpenDots Desktop · asistente de instalación](2026-12-27-opendots-desktop-phase1.md) |
| 2026-12-27 | [OpenDots Desktop · supervisor Windows](2026-12-27-opendots-desktop-phase2.md) |
| 2026-12-27 | [OpenDots Desktop · integración WebView2](2026-12-27-opendots-desktop-phase3.md) |
| 2026-12-28 | [OpenDots Desktop · estabilización y validación gráfica](2026-12-28-opendots-desktop-phase31.md) |
| 2026-12-28 | [OpenDots Desktop · perfiles de modelos y conexiones](2026-12-28-opendots-desktop-phase4.md) |
| 2026-12-28 | [OpenDots Desktop · gateway local, lectura y embeddings](2026-12-28-opendots-desktop-phase5.md) |
| 2026-12-28 | [OpenDots Desktop · autenticación de Hybrid y propuesta de hilos locales](2026-12-28-opendots-desktop-phase5-followup.md) |
| 2026-12-28 | [OpenDots Desktop · piloto SQLite e integración de servicios](2026-12-28-opendots-desktop-phase5-local-threads.md) |
| 2026-12-29 | [OpenDots Desktop · experiencia de escritorio Windows](2026-12-29-opendots-desktop-phase6.md) |
| 2026-12-29 | [OpenDots Desktop Preview · herramientas y búsqueda local](2026-12-29-opendots-desktop-preview-update.md) |
| 2026-12-31 | [OpenDots Desktop · fase 1 de distribución](2026-12-31-opendots-distribution.md) |
| 2026-12-31 | [OpenDots Desktop · fase 2 de distribución con motor incluido](2026-12-31-opendots-managed.md) |
| 2026-12-31 | [OpenDots · actualización y seguimiento](2026-12-31-opendots-validation.md) |

## Integración en main

El 19 de diciembre de 2026, `main` avanzó de `3d8c7e0` a `ce34a73` para incorporar los cinco commits de evaluación internacional. El panel [NG1 e internacional](../../next_lab/index.html) incluye las dos series de resultados. El [atlas SMTR](../architecture/index.html) sigue disponible desde el panel.

| Rama conservada | Checkpoint | Aporte a main |
|---|---|---|
| `research/next` | `1ea753e` | NG1, pilotos LoRA y WSP, evaluación local y evidencia de reproducción |
| `experiment/smtr-hybrid-router` | `3d8c7e0` | Lanzador, embeddings, enrutamiento y ejecución MCP controlada |
| `codex/international-benchmarks` | `ce34a73` | Scripts, resultados pareados, comparación por cohorte y panel A–L |

La comprobación de integración incluyó 48 pruebas de Nano Agent, LoRA, NG1, documentos y evaluación internacional. También se verificaron los paneles WSP y S3, el panel NG1 e internacional en Chromium a 390 y 1.280 px, los resúmenes contra las salidas locales y los hashes de 10 GGUF y cuatro adaptadores.

## Convenciones

- Una entrada por sesión: YYYY-MM-DD-tema.md.
- Separar inteligencia intrínseca, asistencia del runtime y calidad del renderizador.
- Distinguir evidencia de terminal, resultados locales reportados y objetivos pendientes.
- Registrar modelo, configuración, commit, métricas y criterios de éxito.
- Conservar resultados negativos. No publicar pesos, backups, datos privados ni credenciales.

Referencias: [WSP lab](../../wsp_lab/README.md), [LoRA](../../lora_lab/PROGRESS_2026-12-15.md), [Next Generation](../../next_lab/README.md), [Nano Agent](../../nano_agent/README.md), [Document Engine](../../nano_agent/DESIGN.md).
