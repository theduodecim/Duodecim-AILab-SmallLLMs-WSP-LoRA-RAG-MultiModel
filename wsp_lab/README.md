# Small LLM Lab — baseline V0 / WSP

Windows, Python 3.9+ sin dependencias externas. Usa llama.cpp b12977 y el GGUF local. No descarga modelos ni modifica pesos. Inicia un servidor de loopback en un puerto libre y lo cierra al terminar.

## Primeros pasos
Desde la raíz del proyecto, con `engines/llama.cpp/llama-server.exe` y `models/LFM2.5-350M-Q4_K_M.gguf` ya presentes, cerrá el chat interactivo (/exit) y ejecutá:

```powershell
python --version
python .\wsp_lab\lab.py run --limit 5 --label smoke
python .\wsp_lab\lab.py run --label baseline --split dev
```

Si Python se invoca con py, usá py -3. La ejecución completa baseline/dev crea una copia del GGUF original en backups (216 MiB adicionales), verifica SHA-256 y no sobrescribe una copia diferente. El smoke no crea copia.

En benchmarks se generan report.html, results.json, cases.csv, progress.jsonl y server.log. Ctrl+C guarda resultados parciales. Si falla, revisá server.log.

## Evaluación
| Categoría | Desarrollo | Validación |
|---|---:|---:|
| Matemática | 30 | 12 |
| Lógica | 30 | 12 |
| Instrucciones y JSON | 20 | 8 |
| Comprensión y español | 20 | 8 |
| Total | 100 | 40 |

Un mensaje nuevo por caso; temperatura 0, seed 42, máximo 256 tokens, contexto 2048, GPU completa solicitada, Flash Attention. Se solicita desactivar caché de prompts. Precisión estricta combina formato y respuesta; puntuación relajada solo diagnóstica. Las tareas de texto son objetivas y cortas. El conjunto holdout es público y parcialmente comparte plantillas: no utilizarlo para diseñar o seleccionar parches; para una evaluación ciega generar un conjunto separado después de congelar la variante.

Velocidad de respuestas cortas no equivale a tg256. Medir aparte:

```powershell
.\engines\llama.cpp\llama-bench.exe -m ".\models\LFM2.5-350M-Q4_K_M.gguf" -ngl 99 -fa on -p 512 -n 256 -r 5
```

Referencia histórica: 377.72 ± 49.48 t/s (tg256), 3109.77 ± 957.33 t/s (pp512), 276.1 t/s en una respuesta extensa. No son resultados del nuevo laboratorio. VRAM no se mide automáticamente.

## Variantes
Nunca sobrescribir el original. Mantener arquitectura, cuantización, motor y configuración constantes.

```powershell
python .\wsp_lab\lab.py run --label wsp-v1 --model ".\models\Duodecim-LFM-350M-WSP-v1.gguf" --split dev
python .\wsp_lab\lab.py compare ".\benchmarks\baseline-dev-FECHA\results.json" ".\benchmarks\wsp-v1-dev-FECHA\results.json"
```

Sustituir FECHA por las rutas reales. Tras congelar la variante, ejecutar ambos con --split holdout y comparar. No se implementa aún edición de pesos, entrenamiento ni conversión GGUF, ni se garantiza mejora matemática.

Referencias: https://github.com/ggml-org/llama.cpp/tree/master/tools/server y https://github.com/ggml-org/llama.cpp/tree/master/tools/llama-bench
