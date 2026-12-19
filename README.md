 @'

# Small Models with Weight-Space Programming

Experimental research project focused on improving small language models through Weight-Space Programming (WSP), without increasing their parameter count.

## Objectives

- Run local models at 200+ tokens per second.
- Improve intrinsic reasoning through direct weight modifications.
- Preserve model architecture and parameter count.
- Evaluate improvements through reproducible benchmarks.
- Develop a lightweight local agent with filesystem access and tools.
- Avoid external inference APIs.

## Hardware

| Component        | Specification      |
| ---------------- | ------------------ |
| GPU              | NVIDIA GTX 1660 Ti |
| VRAM             | 6 GB               |
| Architecture     | Turing SM 7.5      |
| Memory bandwidth | 288 GB/s           |
| NVIDIA Driver    | 621.24             |
| CUDA             | 13.5               |
| OS               | Windows            |
| Python           | 3.14.7             |
| Inference Engine | llama.cpp b12977   |

## 1. Environment Verification

```powershell
ollama --version
nvidia-smi
py --version
Get-Command llama-cli, llama-bench -ErrorAction SilentlyContinue
```

Ollama is optional and is not required for this experiment.

## 2. Install llama.cpp with CUDA

Download the same build used in the original benchmark:

```powershell
$release = Invoke-RestMethod "https://api.github.com/repos/ggml-org/llama.cpp/releases/tags/b12977"

New-Item -ItemType Directory -Force -Path ".\engines\llama.cpp" | Out-Null

$assets = $release.assets | Where-Object {
    $_.name -like "*win-cuda-13.5-x64.zip"
}

foreach ($asset in $assets) {
    curl.exe -L --fail --progress-bar $asset.browser_download_url -o $asset.name

    if ($LASTEXITCODE -ne 0) {
        throw "Download failed"
    }

    Expand-Archive -Path $asset.name -DestinationPath ".\engines\llama.cpp" -Force
    Remove-Item $asset.name
}
```

### Verify GPU detection

```powershell
.\engines\llama.cpp\llama-cli.exe --list-devices
```

Verified output:

```text
CUDA0: NVIDIA GeForce GTX 1660 Ti (6143 MiB, 5134 MiB free)
```

## 3. Download the Original Model

Model: Liquid AI LFM2.5 350M Q4_K_M.

```powershell
New-Item -ItemType Directory -Force -Path ".\models" | Out-Null

curl.exe -L --fail -C - --progress-bar "https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/resolve/main/LFM2.5-350M-Q4_K_M.gguf" -o ".\models\LFM2.5-350M-Q4_K_M.gguf"
```

| Property     | Value      |
| ------------ | ---------- |
| Parameters   | 354.48M    |
| Quantization | Q4_K_M     |
| Model size   | 216.41 MiB |
| Format       | GGUF       |

## 4. Performance Benchmark

```powershell
.\engines\llama.cpp\llama-bench.exe -m ".\models\LFM2.5-350M-Q4_K_M.gguf" -ngl 99 -fa on -p 512 -n 256 -r 5
```

### Verified Results

| Test                    | Tokens/s | Standard deviation |
| ----------------------- | -------: | -----------------: |
| Prompt processing pp512 |  3109.77 |             957.33 |
| Text generation tg256   |   377.72 |              49.48 |

The initial generation target of 200 tokens/s was exceeded by 88.86%.

### Potential Engine Optimizations

llama.cpp reported suboptimal performance because the GTX 1660 Ti lacks Tensor Cores.

Suggested compilation parameters:

```text
-DCMAKE_CUDA_ARCHITECTURES="61-virtual;80-virtual"
-DGGML_CUDA_FORCE_MMQ=ON
```

These require a compatible CUDA 12 build.

Future experiments:

- CUDA 12.4.
- Custom CUDA MMQ compilation.
- Vulkan backend.
- Alternative inference engines.
- Alternative quantizations.

These optimizations have not yet been benchmarked.

## 5. Interactive Chat

```powershell
.\engines\llama.cpp\llama-cli.exe -m ".\models\LFM2.5-350M-Q4_K_M.gguf" -ngl 99 -fa on -c 2048
```

Chat commands:

```text
/clear
/exit
```

Observed generation speeds ranged from zero tokens for empty responses to 320.9 tokens/s.

A longer Spanish response achieved 276.1 tokens/s.

### Observed Limitations

- Incorrect elementary arithmetic.
- Poor multi-step reasoning.
- Hallucinated factual information.
- Inconsistent instruction following.
- Limited structured output capabilities.
- No filesystem access through the current chat interface.
- No command execution tools through the current chat interface.

Filesystem access requires an external agent runtime and validated tools. Weight modifications alone cannot provide this capability.

## 6. Automated Evaluation Laboratory

The laboratory uses Python standard-library modules and llama.cpp.

No additional Python packages are required for the current evaluator.

### Smoke Test

```powershell
py .\wsp_lab\lab.py run --limit 5 --label smoke
```

Verified results:

| Metric                    |     Result |
| ------------------------- | ---------: |
| Tests                     |          5 |
| Correct                   |          0 |
| Technical errors          |          0 |
| Median generation speed   | 171.23 t/s |
| Weighted generation speed | 282.33 t/s |

### Development Benchmark

```powershell
py .\wsp_lab\lab.py run --label baseline --split dev
```

### Holdout Benchmark

```powershell
py .\wsp_lab\lab.py run --label baseline --split holdout
```

### Open Latest HTML Report

```powershell
$latest = Get-ChildItem ".\benchmarks" -Directory | Sort-Object LastWriteTime -Descending | Select-Object -First 1

Start-Process (Join-Path $latest.FullName "report.html")
```

## 7. Baseline V0 Results

Recorded on December 14, 2026.

| Capability                | Development | Holdout | Combined |
| ------------------------- | ----------: | ------: | -------: |
| Mathematics               |        1/30 |    0/12 |     1/42 |
| Logic                     |       21/30 |    7/12 |    28/42 |
| Instructions              |        5/20 |     2/8 |     7/28 |
| Spanish and comprehension |        7/20 |     1/8 |     8/28 |
| Total                     |      34/100 |   10/40 |   44/140 |
| Strict accuracy           |         34% |     25% |   31.43% |
| Relaxed accuracy          |         38% |     30% |   35.71% |

### Performance Metrics

| Metric                    | Development |    Holdout |
| ------------------------- | ----------: | ---------: |
| Median generation speed   |  199.54 t/s | 179.71 t/s |
| Weighted generation speed |  260.81 t/s | 299.41 t/s |
| Median wall latency       |    92.09 ms |   84.47 ms |
| Technical errors          |           0 |          0 |

Synthetic benchmarks and short-answer generation measurements are not directly equivalent.

The holdout dataset is publicly accessible. A new independent evaluation dataset should be used after freezing the final experimental model.

## 8. Weight-Space Programming

Experimental objectives:

- Improve intrinsic model capabilities.
- Modify weights directly.
- Avoid gradient descent, LoRA and traditional training.
- Preserve the original checkpoint.
- Maintain the same architecture and parameter count.
- Produce reproducible weight modification scripts.
- Evaluate against unchanged benchmarks.
- Avoid hardcoded answers and benchmark contamination.

### Experimental Targets

| Metric                     | Baseline V0 |               Target V1 |
| -------------------------- | ----------: | ----------------------: |
| Development accuracy       |         34% |                     50% |
| Holdout accuracy           |         25% |                     40% |
| Development mathematics    |       3.33% |                     20% |
| Synthetic generation speed |  377.72 t/s |                200+ t/s |
| Parameters                 |     354.48M |                 354.48M |
| Model size                 |  216.41 MiB | Approximately unchanged |

Targets are experimental and are not guaranteed improvements.

### Measured WSP results · 2026-12-14

The HTTP evaluator timed out before the first case because this environment denied loopback connections. The paired CUDA runs below use llama-completion b12977, the embedded Jinja template and unchanged lab.score on all 100 dev cases. The CLI control matched 95 historical responses and all 100 prompt token counts. Use the CLI control for weight deltas.

| Metric | Historical server | Original CLI | WSP v1 CLI | WSP v2 CLI |
|---|---:|---:|---:|---:|
| Strict | 34/100 | 35/100 | **40/100** | 36/100 |
| Relaxed | 38/100 | 39/100 | 40/100 | 41/100 |
| Mathematics | 1/30 | 1/30 | 1/30 | 1/30 |
| Logic | 21/30 | 21/30 | 21/30 | 21/30 |
| Instructions | 5/20 | 5/20 | **10/20** | 5/20 |
| Spanish and comprehension | 7/20 | 8/20 | 8/20 | **9/20** |

V1 reduced four Q6_K scales in the shared Markdown fence row. Five JSON object prompts passed, all five array prompts still failed. Requested Markdown fences appeared in 1/3 exploratory probes versus 3/3 for the control. V2 independently reduced late query normalization weights by 10%. It fixed one Spanish choice and left all logic answers unchanged. Neither intervention established improved arithmetic or general reasoning.

| Synthetic CUDA test (t/s, five repeats) | Original rerun | WSP v1 | WSP v2 |
|---|---:|---:|---:|
| pp512 | 2998.05 ± 1181.13 | 2915.78 ± 968.41 | 3526.33 ± 41.75 |
| tg256 | 396.96 ± 60.35 | 387.09 ± 48.07 | 415.40 ± 5.04 |

All files retain 354,483,968 parameters and 229,312,224 bytes (216.41 MiB of tensor data reported by llama-bench). No speedup is inferred. See [experiment log](WSP_PROGRESS.md) for reproduction, limitations and server verification.

```powershell
py wsp_lab/wsp.py inspect
py wsp_lab/wsp.py v1
py wsp_lab/wsp.py v2
py wsp_lab/offline_dev.py --version v1
py wsp_lab/offline_dev.py --version v2
```

### Session 2 · frozen WSP v10

[Interactive evolution dashboard](wsp_lab/evolution.html) · [Results CSV](wsp_lab/evolution.csv) · [Research notes](SESSION2.md) · [Reproduction log](WSP_PROGRESS.md)

Ten additional interventions were tested on development only. The selected model, Duodecim-LFM-350M-WSP-v10.gguf, changed 9,344 effective weights (0.002636%) and retained 354,483,968 parameters. CUDA tg256 averaged 421.79 ± 1.48 tokens/s. V10 scored 43/100 strict versus 35/100 for the matched original and 40/100 for v1. The eight gains over the original were five JSON objects and three Spanish answers. Math stayed at 1/30 and logic at 21/30.

An independent 40-prompt check created after freezing v10 scored 5/40 versus 3/40. Both additional strict passes came from removing Markdown fences around already correct objects. These results support a narrow formatting improvement. They do not establish general reasoning gains. This separate suite has a different task mix from development.

## 9. Future Local Agent

Planned capabilities:

- File listing.
- File reading.
- File creation.
- File editing.
- Mathematical calculation.
- Local search.
- Structured tool calling.
- Authorized command execution.
- Workspace isolation.
- Persistent memory.

Agent-assisted performance will be evaluated separately from intrinsic model intelligence.

## 10. Project Structure

```text
small_llm_test/
  engines/
    llama.cpp/
  models/
  backups/
  benchmarks/
  wsp_lab/
    lab.py
    dev.json
    holdout.json
    README.md
  .gitignore
  LICENSE
  README.md
```

Model weights, engine binaries, backups and generated benchmark outputs remain local and are excluded from Git.

## 11. Git Synchronization

Initialize an existing local project directory:

```powershell
git init
git remote add origin https://github.com/theduodecim/testing_small_models_with_Weight-Space-Programming.git
git fetch origin
git switch -c main --track origin/main
```

Update an already synchronized repository:

```powershell
git pull origin main
```

## 12. Roadmap

**[Session 4 results](lora_lab/PROGRESS_2026-12-15.md)** · [LoRA dashboard](lora_lab/index.html) · [Protocol](lora_lab/SESSION4_PROTOCOL.md) · [Prompt](prompts/SESSION4.md)

LoRA V1 training, merging and GGUF export completed successfully. The candidate achieved 50.89% coverage, 16/36 strict answers and 429.94 synthetic tokens/s at approximately 229 MB. WSP V10 remains the reference due to historical accuracy and logic regressions. Independent validation remains pending.

**[Session 3 results](SESSION3.md)** · [Evolution dashboard](wsp_lab/s3/index.html) · [Measurements](wsp_lab/s3/ranking.csv) · [Protocol](wsp_lab/SESSION3_PROTOCOL.md) · [Prompt](prompts/SESSION3.md)

V10 remains the best WSP candidate after experiments V13-V21.

**[Research roadmap](ROADMAP.md)** — General model improvement remains the priority. Agent assistance is evaluated separately.

- [X] NVIDIA GPU verification
- [X] llama.cpp CUDA installation
- [X] Original GGUF download
- [X] 200+ tokens/s synthetic benchmark
- [X] Interactive chat
- [X] GitHub repository
- [X] Automated evaluation laboratory
- [X] Original model backup
- [X] 100 development tests
- [X] 40 holdout tests
- [X] Weight-space architecture analysis
- [X] Direct weight modification
- [X] Experimental WSP model
- [X] Before/after benchmark comparison
- [ ] Independent generalization evaluation
- [ ] Local agent with tools
- [ ] Alternative inference engine benchmarks

## References

- https://github.com/ggml-org/llama.cpp
- https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF
- https://huggingface.co/LiquidAI/LFM2.5-350M

## Author

Juan Sebastian Cabrera - DuodecimStudio

Experimental local AI research project.
'@ | Set-Content -Path ".\README.md" -Encoding UTF8

git add README.md
git commit -m "docs: document installation, verified benchmarks and WSP roadmap"
git push origin ma

# Testing Small Models with Weight-Space Programming

Laboratorio de evaluación local para LFM2.5 350M y futuras variantes WSP. No contiene pesos ni motores; reutiliza los archivos locales existentes.

Desde la raíz, con Python 3.9+ y llama.cpp instalado:

```powershell
python .\wsp_lab\lab.py run --limit 5 --label smoke
python .\wsp_lab\lab.py run --label baseline --split dev
```

Consultar [documentación del laboratorio](wsp_lab/README.md). El conjunto de validación es público: no usarlo para diseñar parches; reservar una evaluación nueva e independiente si se necesita una prueba ciega.


## DuodecimModel Next Generation (NG1)

Se conservan V10 y todos los modelos previos. El piloto con Qwen4 local produjo 68 respuestas verificadas de 80, dos entrenamientos LoRA y seis GGUF experimentales. Hybrid obtuvo 41/100 en el desarrollo original frente a 42/100 de V10 y 34/100 del original. En NG1 final obtuvo 4/32 frente a 1/32 y 2/32. No se demostró superioridad general. Los diez modelos obtuvieron 0/12 en la prueba profesional estricta. El PDF asistido se mide por separado.

[Informe y resultados](next_lab/README.md) · [Panel](next_lab/index.html) · [Reanudar](next_lab/RESUME.md) · [Hashes](next_lab/hashes.json)
