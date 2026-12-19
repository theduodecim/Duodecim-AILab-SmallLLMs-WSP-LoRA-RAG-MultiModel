# WSP experiment · 2026-12-14

Base 7baad56. Development only. One intervention built. Original and backup SHA-256 match the recorded baseline in benchmarks/baseline-dev-20261214-003755-460800. No training, conversion or re-quantization.

## Diagnosis and v1

16 blocks with attention in 2, 5, 8, 10, 12, 14 (zero-based, 16 heads, Q/K norms), short convolutions elsewhere (width 3). Hidden width 1024, FFN 4608, 65,536 tokens. 148 tensors (82 Q4_K, 11 Q6_K, 55 F32), 354,483,968 parameters. A tied token table, no separate output.weight. Embedded LFM2 tokenizer and chat template. Baseline 34 strict, 38 relaxed. All ten JSON outputs fenced, four recoverable by relaxed scoring. Math only 1/30 even relaxed. Some logic errors recur on the same templates. Spanish errors include translation and number agreement.

Hypothesis: attenuating the standalone Markdown fence row by 20% should lower its positive output logit and allow raw JSON. This is a formatting intervention. It also affects input embeddings for that token and may harm requested Markdown. No expected answers are used. No claim about arithmetic. Four Q6_K FP16 scales in token_embd.weight row 26298 change 1,009 nonzero weights. See wsp_lab/wsp-v1.json for offsets, values and hashes. Export checks SHA after restoring original scales in memory. Revert by selecting the original model.

## Reproduce from repository root

```powershell
py wsp_lab/wsp.py inspect
py wsp_lab/wsp.py v1
py wsp_lab/lab.py run --label control --split dev
py .\wsp_lab\lab.py run --label wsp-v1 --model ".\models\Duodecim-LFM-350M-WSP-v1.gguf" --split dev
.\engines\llama.cpp\llama-bench.exe -m ".\models\Duodecim-LFM-350M-WSP-v1.gguf" -ngl 99 -fa on -p 512 -n 256 -r 5
```

This session used Python 3.12.14 (bundled interpreter, WindowsApps py alias unavailable). Local TCP client connections fail with WinError 10013. Next: finish speed test and check offline CLI parity against all original answers before reporting paired results. Primary Git metadata is read-only, so commits use a separate local Git directory under benchmarks.

## Measurement checkpoint

- CUDA b12977 (1579b0254), GTX 1660 Ti, same llama-bench arguments on each file. Local logs benchmarks/control-direct-bench.txt and benchmarks/wsp-v1-bench.txt. Control pp512 2998.05 ± 1181.13, tg256 396.96 ± 60.35. V1 pp512 2915.78 ± 968.41, tg256 387.09 ± 48.07 t/s. Historical tg256 377.72 ± 49.48. Variability precludes a speedup claim.
- Both lab.py commands timed out after the server loaded, before any case. Failed runs control-dev-20261214-004420-244107 and wsp-v1-dev-20261214-004655-709305 are not scores. The loopback health request was denied. llama-cli also depends on HTTP.
- Resume with `py wsp_lab/offline_dev.py`. It uses llama-completion.exe, the embedded Jinja chat template, one fresh process per case, greedy decoding, seed 42, 256 output tokens, context 2048, Flash Attention and 99 requested GPU layers. It removes only CLI framing, imports lab.score unchanged, and checkpoints to benchmarks/offline-{control,v1}-cuda.jsonl. Use the paired control to account for any transport or runtime differences. Do not compare CLI wall time to HTTP.

## Intervention 2 of 3 · independent attention test

Every baseline logic miss was either the later subject of an arrival statement (4) or an existing numeral from a sequence (5). Some sequences repeat. Hypothesis: softer late attention might reduce distractor copying. This is a behavioral clue, not direct evidence of attention saturation. Scale the 64 F32 query normalization gains in each of blocks 10, 12 and 14 by 0.90 from the original. With fixed incoming states this shrinks query-key scores before softmax. Earlier layers and keys are preserved. Check whether sequence and arrival errors fall without harming other tasks. This is independent of v1. See wsp_lab/wsp-v2.json for all 192 changes by tensor and source/output hashes.

```powershell
py wsp_lab/wsp.py v2
py wsp_lab/offline_dev.py --version v2
.\engines\llama.cpp\llama-bench.exe -m ".\models\Duodecim-LFM-350M-WSP-v2.gguf" -ngl 99 -fa on -p 512 -n 256 -r 5
```

Offline control complete. 95/100 outputs equal the historical server strings. Differences on math-09, instruction-15, text-02, text-13, text-18. Only text-13 changes grade (+1). Offline strict 35, relaxed 39. Use 35, not 34, for causal comparisons. Next: complete paired runs, inspect regressions, verify hashes.

## Final paired results · two interventions completed

| Dev measure | Historical HTTP | CLI control | v1 | v2 |
|---|---:|---:|---:|---:|
| Strict /100 | 34 | 35 | 40 | 36 |
| Relaxed /100 | 38 | 39 | 40 | 41 |
| Math /30 | 1 | 1 | 1 | 1 |
| Logic /30 | 21 | 21 | 21 | 21 |
| Instructions /20 | 5 | 5 | 10 | 5 |
| Spanish /20 | 7 | 8 | 8 | 9 |

- All 300 CLI completions ended with the expected end marker. The control matched every prompt token count in the historical server log. The first verbose prompt showed one BOS and the user/assistant delimiters. The embedded tokenizer and chat template are byte-identical across models. There was no conversion. The role of original Q4 quantization in absolute accuracy remains unknown without a higher-precision control.
- V1 changed exactly ten responses. All five objects passed (+5 strict, +1 relaxed). Four were already semantically correct under relaxed scoring, and instruction-05 also corrected a name. Arrays still failed and sometimes acquired explanatory text. No strict losses on dev. Three additional explicit Markdown requests produced paired fences in 3/3 original versus 1/3 v1. This diagnostic counts delimiters only. See benchmarks/markdown-probe.json for answers and wsp_lab/wsp-results.json for prompts. Keep v1 as a format experiment, retain original for general use.
- V2 changed ten responses, including five math answers that stayed incorrect. No logic output changed. The copying hypothesis did not yield the predicted gain. Only text-03 gained strict credit (té instead of Café), no strict losses. V2 pp512 3526.33 ± 41.75 and tg256 415.40 ± 5.04 t/s (benchmarks/wsp-v2-bench.txt). CUDA kernel caching was enabled for v2. These timings are descriptive, with no hardware isolation.
- Both variants remain local under models. Full GGUF size is 229,312,224 bytes per file. Parameter shapes and model metadata are unchanged. SHA-256 of the original and backup were checked again after export. No evaluator or dataset changes. The 100 dev cases contain only 96 unique prompts and share templates. These exploratory gains do not establish generalization. No third intervention or holdout evaluation.

## Resume here

The scripts and manifests are wsp_lab/wsp.py, wsp_lab/offline_dev.py, wsp_lab/wsp-v1.json, wsp_lab/wsp-v2.json and wsp_lab/wsp-results.json. Re-running offline_dev.py checks and resumes existing JSONL records. For a fresh run move those local JSONL files to a separate folder first. Commands above are relative to the project root.

Next, verify the frozen v1 using the HTTP evaluator in a terminal with loopback access. Run the control and v1 lab.py commands above, then compare completed runs only.

```powershell
$control = Get-ChildItem benchmarks/control-dev-* -Directory | Sort-Object Name -Descending | Select-Object -First 1
$v1 = Get-ChildItem benchmarks/wsp-v1-dev-* -Directory | Sort-Object Name -Descending | Select-Object -First 1
py wsp_lab/lab.py compare "$($control.FullName)/results.json" "$($v1.FullName)/results.json"
py wsp_lab/lab.py compare benchmarks/baseline-dev-20261214-003755-460800/results.json "$($v1.FullName)/results.json"
```

The incremental history is exported to benchmarks/wsp-local.bundle based on 7baad56. To import in a writable clone at that base with a clean worktree, use `git fetch /path/to/wsp-local.bundle HEAD:wsp-local` then `git merge --ff-only wsp-local`. In this workspace the files already exist and main is unchanged. No remote push.

## Session 2

Base d6b8dca. Se conserva el histórico de la sesión 1. Evaluación CUDA con llama-completion b12977, 100 casos de desarrollo, lab.score sin cambios. Velocidad tg256 con cinco repeticiones. Los diagnósticos adicionales no suman puntos a desarrollo.

| Modelo | Padre | Dev | Mat. | Lóg. | Instr. | Esp. | tg256 | Pesos | Δ padre | Estado |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| control | — | 35 | 1 | 21 | 5 | 8 | 396.96 | 0 | +0 | control |
| v1 | control | 40 | 1 | 21 | 10 | 8 | 387.09 | 1009 | +5 | mejora |
| v2 | control | 36 | 1 | 21 | 5 | 9 | 415.4 | 192 | +1 | mejora |
| v3 | v1 | 41 | 1 | 21 | 10 | 9 | 406.08 | 1201 | +1 | mejora |
| v4 | v3 | 36 | 1 | 21 | 5 | 9 | 421.85 | 1201 | -5 | retroceso |
| v5 | v3 | 41 | 1 | 21 | 10 | 9 | 415.66 | 14500 | +0 | empate |
| v6 | v3 | 40 | 0 | 21 | 10 | 9 | 422.94 | 14513 | -1 | retroceso |
| v7 | v3 | 41 | 1 | 21 | 10 | 9 | 422.09 | 1393 | +0 | empate |
| v8 | v3 | 41 | 1 | 21 | 10 | 9 | 421.04 | 2203 | +0 | empate |
| v9 | v4 | 41 | 1 | 21 | 10 | 9 | 422.37 | 3202 | +5 | mejora |
| v10 | v9 | 43 | 1 | 21 | 10 | 11 | 421.79 | 9344 | +2 | mejora |
| v11 | v10 | 39 | 0 | 20 | 9 | 10 | 424.66 | 11392 | -4 | descartado |
| v12 | v10 | 43 | 1 | 21 | 10 | 11 | 425.82 | 9345 | +0 | empate |

### v3 · mejora

Combinar la reducción de cercas Markdown de v1 con la atención tardía más suave de v2 para conservar objetos JSON y reducir la copia de distractores.

Ganancias frente al padre dev-text-03. Pérdidas ninguna.
JSON válido 5/10, Markdown 1/3, variables 0/4, herramientas 0/4. SHA-256 `caf4b2f813ded88ef609b733a99154ed59a2588863d16b323b9b423fa5461fce`.

### v4 · retroceso

Reducir a 8 % la atenuación del delimitador de Markdown para recuperar bloques solicitados sin perder objetos JSON. Se mantiene la atención de v3.

Ganancias frente al padre ninguna. Pérdidas dev-instruction-01, dev-instruction-05, dev-instruction-09, dev-instruction-13, dev-instruction-17.
JSON válido 0/10, Markdown 3/3, variables 0/4, herramientas 0/4. SHA-256 `8c69f2c63ba65ab066fadd6da5ad519884b0469fedfb3c9926713986d3e29d7f`.

### v5 · empate

Aumentar 25 % la proyección ascendente de los 13 canales del bloque 14 con contraste numérico superior a dos para comprobar si distinguen mejor los operandos.

Ganancias frente al padre ninguna. Pérdidas ninguna.
JSON válido 5/10, Markdown 1/3, variables 0/4, herramientas 0/4. SHA-256 `4200edceb5ce4a33c15d6f7f415960de3244b93ab023733d8eada287cb69288f`.

### v6 · retroceso

Ablacionar los mismos 13 canales de v5. Si participan en identificar números, eliminarlos debe cambiar las predicciones aritméticas aunque reforzarlos no haya dado aciertos.

Ganancias frente al padre ninguna. Pérdidas dev-math-22.
JSON válido 5/10, Markdown 1/3, variables 0/4, herramientas 0/4. SHA-256 `239d3bd568c4db6fc77ca855a6aa5f973b93a841027cfd2e5985ac6f93cdb72a`.

### v7 · empate

Aumentar 12 % la ganancia de consulta en los bloques 2, 5 y 8. Una atención inicial más concentrada podría retener operandos y nombres antes de las capas finales.

Ganancias frente al padre ninguna. Pérdidas ninguna.
JSON válido 5/10, Markdown 1/3, variables 0/4, herramientas 0/4. SHA-256 `e49c4e6a8a8216456806795f0a4cb11b4c5fc81717d1c1071e861eb82547a201`.

### v8 · empate

Reforzar 15 % la apertura de listas compactas. Los objetos ya respetan el formato, pero las cinco listas empiezan con texto explicativo. Medir también si se anidan listas incorrectamente.

Ganancias frente al padre ninguna. Pérdidas ninguna.
JSON válido 10/10, Markdown 1/3, variables 0/4, herramientas 0/4. SHA-256 `ddf0c440e026bfd9e859089d4a12fbbdb77fbbea7e1a3ac5c753f2d429121eac`.

### v9 · mejora

Reforzar los inicios de objeto con salto de línea y de lista compacta en v4. Se busca conservar el Markdown solicitado sin perder la sintaxis JSON recuperada por v8.

Ganancias frente al padre dev-instruction-01, dev-instruction-05, dev-instruction-09, dev-instruction-13, dev-instruction-17. Pérdidas ninguna.
JSON válido 5/10, Markdown 3/3, variables 0/4, herramientas 0/4. SHA-256 `2a64f23486a6b030e98acca8e7bffe8d089671d8aee255fb1b4fdb2cfdc9223f`.

### v10 · mejora

Aumentar un 18 % el coeficiente central de cada filtro en los bloques 3 y 4 y restaurar la norma individual. Probar si retener más del token adyacente ayuda a vincular operaciones, nombres y variables.

Ganancias frente al padre dev-text-10, dev-text-19. Pérdidas ninguna.
JSON válido 5/10, Markdown 3/3, variables 0/4, herramientas 0/4. SHA-256 `0a89de7aff49d34f43405602d438a38a47e54d7b4b12bbedb3d389855b6a7f54`.

### v11 · descartado

Reducir 8 % las ganancias de normalización del MLP de los bloques 14 y 15, las de mayor RMS. Probar si el modelo prioriza las opciones del contexto al elegir herramientas y palabras en español.

Ganancias frente al padre ninguna. Pérdidas dev-instruction-05, dev-logic-09, dev-math-22, dev-text-10.
JSON válido 5/10, Markdown 2/3, variables 0/4, herramientas 0/4. SHA-256 `f928874ced57138c80746828433a3bb5349355a98f83bff51c22beb130a4c2d6`.

### v12 · empate

Probar una dosis mayor en las convoluciones que recuperaron dos respuestas en español. Cambiar el factor central de 1,18 a 1,35 sobre el original y conservar las normas para verificar si mejora la retención de términos y operandos.

Ganancias frente al padre ninguna. Pérdidas ninguna.
JSON válido 5/10, Markdown 3/3, variables 0/4, herramientas 0/4. SHA-256 `4f2f7fcf18df224a73d29c61109267f190ddbf27730e0ddcde08b48da40f4656`.

### Continuación

Mejor candidato **v10**. Intervenciones completadas 10/10.
Ejecutar `py wsp_lab/experiment.py vN` para retomar una receta registrada en `wsp_lab/recipes.json`. Los manifiestos wsp-vN.json guardan el padre, las escalas y los offsets. Las trazas están en benchmarks/session2. Para regenerar los informes usar `py wsp_lab/tracker.py`.

Selección congelada en frozen.json. Sin ajustes posteriores.

Validación separada en validation-results.json. Véase SESSION2.md para la interpretación.

## Sesión 3 · 14 de diciembre de 2026

Se conserva **V10**. Nueve intervenciones independientes sobre V10, de V13 a V21, quedaron por debajo de los criterios de promoción. Ningún par habilitó la combinación prevista. El [registro de cada intervención](wsp_lab/s3/PROGRESS.md) incluye hipótesis, pesos, hashes y respuestas. El [panel](wsp_lab/s3/index.html) separa esta serie por HTTP del historial anterior por CLI.

V0 obtuvo 34/100 y V10 42/100 en el control contemporáneo. V18 igualó el 46,30 % de cobertura de V10 en desarrollo. Congelada en a5e92b9 solo para contraste, empató de nuevo en 1/24 estricto con ambos controles. No hubo ajustes posteriores. Las 24 consignas finales quedan como evidencia conocida.

El [informe](SESSION3.md) detalla la terminación anticipada con JSON válido, la prueba de fragmentación, las limitaciones y los comandos de auditoría. Rama independiente research/session3-retention sobre 424da0e. El bundle de la sesión queda en benchmarks/wsp-session3.bundle. Próximo paso pendiente de revisión del propietario. Conservar V10 y revisar las omisiones antes de autorizar otra línea de investigación.

## Sesión 4 · 14 de diciembre de 2026

Se recuperó 0bcbbce y se integró c58d0c0 en research/session4-lora. Los dos controles reprodujeron las 136 respuestas de la sesión 3. V10 conserva 42/100, 46,30 % de cobertura y 403,61 tok/s en tg256. Se verificaron 22 modelos y 432 pares sintéticos de 32 familias. El corpus está congelado en d0c8bb9.

La resolución DNS bloqueó el checkpoint nativo y PyTorch. Cero pasos LoRA. Conservar V10. El [informe](SESSION4.md) describe la reanudación con lora_lab/resume.ps1 y el [panel](lora_lab/index.html) mantiene los controles separados. El historial se preserva en benchmarks/wsp-session4.bundle.

## DuodecimModel Next Generation · 18–19 de diciembre de 2026

Tras el [cierre de LoRA V1](lora_lab/PROGRESS_2026-12-15.md), la rama `research/next` aplicó los cambios de V10 a tres padres compatibles. Se comprobaron vocabulario, geometría y bytes antes de editar los 9.344 valores efectivos. [WSP](next_lab/results/WSP-weights.json) parte de la reconversión nativa. [Hybrid](next_lab/results/Hybrid-weights.json) parte de Curriculum y [Blend](next_lab/results/Blend-weights.json) parte de su actualización al 50 %.

Se mantuvo V10. Hybrid reprodujo 168 respuestas de desarrollo y perdió cobertura S3. El checkpoint local de selección `6522fb3` corresponde a [d10e943](https://github.com/theduodecim/testing_small_models_with_Weight-Space-Programming/commit/d10e94378bd72c9b8e84ce487f0e373a744ac852) en GitHub. El cierre experimental local `3a4f42e` se conserva en `benchmarks/duodecim-next.bundle`.

[Registro cronológico](docs/progress/2026-12-19-next-generation.md) · [Resultados y regresiones](next_lab/README.md) · [Reanudación y artefactos locales](next_lab/RESUME.md)
