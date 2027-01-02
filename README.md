# Small Models with Weight-Space Programming

Duodecim studies whether direct weight edits, local distillation and LoRA can improve LFM2.5-350M while keeping the deployed architecture at 354,483,968 parameters.

**WSP V10 remains the general reference.** The latest [Next Generation pilot](next_lab/README.md) evaluated six new Q4_K_M variants and four controls on a GTX 1660 Ti. Hybrid is the frozen experimental candidate. It improved on a small independent set but lost historical accuracy and information coverage relative to V10.

[Research roadmap](ROADMAP.md) · [Progress log](docs/progress/README.md) · [NG1 results CSV](next_lab/evolution.csv) · [Local inference guide](next_lab/RESUME.md)

## International evaluations · 2026-12-19

[Interactive tables A–L](next_lab/index.html#international-J) · [Protocol and results](docs/progress/2026-12-19-international.md) · [CSV by cohort](next_lab/international/results/comparison.csv) · [Reproduction](next_lab/RESUME.md#evaluación-internacional)

The three frozen Q4_K_M models share one generation template for the local comparisons. IFEval strict prompt accuracy was 376/541 for the original, 369/541 for V10 and 379/541 for Hybrid. The paired differences from the original are inconclusive. On the full MTEB SICK-R test split, mean-pooled embeddings achieved Spearman correlations of 0.53582, 0.53496 and 0.53844 respectively. This is one English similarity task.

GSM8K strict exact match was 8, 8 and 15 correct out of 1,319. With flexible numeric extraction, the same outputs scored 283, 270 and 256. Hybrid more often emitted the requested answer marker. These results do not establish an arithmetic gain.

The [Ai2 Olmicro report](https://allenai.org/papers/olmicro#page=42) gives 30.5 to **LFM2.5-350M-Base**. The local GGUF comes from the instruction-tuned line. No overall international rank is assigned to the local models.

Use `npm run public:status` for checkpoints and `npm run public:verify` for the portable summaries. Open `next_lab/index.html` locally with the adjacent `international/` directory. The architecture atlas and historical NG1 tables are preserved.

## Model artifacts, private backups and access · 2026-12-27

The GitHub repository is public; experimental GGUF weights are stored separately in a private Hugging Face repository.

- [Hugging Face account repositories](https://huggingface.co/settings/repos) (sign in to manage your repositories).
- [Duodecim Models — private model files](https://huggingface.co/duodecim/Duodecim-Models/tree/main/models).
- [Verified backup snapshot](https://huggingface.co/duodecim/Duodecim-Models/commit/74e73526d222bd79ee5cae8dbe5ed9fa4740d747).
- [Duodecim Musical RAG — dataset repository](https://huggingface.co/datasets/duodecim/Duodecim-Musical-RAG) (created for private backup; data upload and verification pending).

The model backup contains 11 GGUF files (approximately 2.52 GB). All 11 remote SHA-256 hashes matched the local files, and repository privacy was confirmed.

| Family | Retained artifacts |
|---|---|
| Original | LFM2.5-350M-Q4_K_M |
| WSP | V10 (general reference), V21 (latest retained iteration) |
| LoRA | Native, V1 |
| Next Generation | Hybrid, Blend, Curriculum, Half, Mixed, WSP |

The 19 other WSP iterations (V1–V9 and V11–V20) were removed locally and are not included in this backup. Historical research records remain in Git; exact reproduction of discarded binaries is not guaranteed. Approximately 4.06 GiB was reclaimed.

### Restore models on another computer

From the GitHub checkout root, using an authorized Hugging Face account:

```powershell
python -m pip install huggingface_hub==1.4.1
hf auth login
hf download duodecim/Duodecim-Models --repo-type model --local-dir . --include "models/*.gguf"
```

Use the existing compatible Python environment or a separate environment for the download CLI. Never commit access tokens. The download restores the files under `models/`. For Hybrid alone:

```powershell
hf download duodecim/Duodecim-Models models/DuodecimModel-Next-Hybrid.gguf --local-dir .
```

The Musical RAG code and documentation are public under [RAG/](RAG/README.md); the local index and private library artifacts under `RAG/private/` are excluded from Git. Dataset restoration instructions will be added after its backup is completed and verified.

**Request access:** Researchers or developers interested in the experimental model weights may contact [Juan Sebastian (DuodecimStudio)](https://github.com/theduodecim) to discuss access, subject to applicable model licenses and permissions. The original Liquid AI model remains available from its [upstream repository](https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF).

## Quick Start - Interactive Model Launcher

DuodecimModel provides an interactive CLI launcher for running local models.

### Available commands

| Command | Description |
|---|---|
| `npm run dev` | Interactive model selector |
| `npm run dev:hybrid` | Launch Hybrid directly |
| `npm run dev:v10` | Launch WSP v10 directly |
| `npm run check` | Verify the default model |

Run `npm run dev` from the repository root and select:

- [1] DuodecimModel Next Hybrid
- [2] DuodecimModel WSP v10
- [0] Exit

### Local API

OpenAI-compatible endpoint: `http://127.0.0.1:8091/v1`

Requires Node.js, npm, the existing Python virtual environment and local model artifacts.

Currently configured for Windows.

Press Ctrl+C to stop the server.

### Embeddings mode

Run: npm run dev:embeddings

Alternatively, select option 3 in the interactive launcher.

- Endpoint: http://127.0.0.1:8091/v1/embeddings
- Vector dimensions: 1024
- Pooling: mean
- Intended use: semantic search and MCP tool routing.

Generation and embeddings are separate launch modes.

## SMTR Lab - Small Model Tool Routing

Experimental MCP tool selection using DuodecimModel Next Hybrid.

- 354,483,968 parameters.
- Q4_K_M, approximately 227 MB.
- 1024-dimensional embeddings with mean pooling.
- Local inference on GTX 1660 Ti.
- Dynamic discovery of 13 TuxGuitar MCP tools.
- Seven ranking strategies evaluated.
- No additional weight training during this experiment.

| Metric | Development | Validation |
|---|---:|---:|
| Semantic + Lexical Top 1 | 84.62% | 73.08% |
| Semantic + Lexical Top 3 | 100% | 80.77% |

The lexical-only validation baseline achieved 57.69% Top 1.
Adding embeddings improved this result by 15.39 percentage points.

**2026-12-19 evidence update.** The preceding figures refer to the initial F/G comparison. Corrected H/I validation was 19/26 vs 16/26 (+11.54 percentage points). At the separately calibrated H threshold, 12 of 17 accepted queries were correct and four of 14 negatives were accepted. The peak of 137.47 requests/s covers embedding plus legacy F ranking. It excludes tool execution. Hybrid occupies 229,314,592 bytes on disk. [Paired evidence and limitations](docs/progress/2026-12-19-international.md).

### Reproduction

| Command | Purpose |
|---|---|
| `npm ci` | Install locked dependencies |
| `npm run dev:embeddings` | Start the local embedding server |
| `npm run mcp:discover` | Discover MCP tools |
| `npm run mcp:benchmark` | Development benchmark |
| `npm run mcp:validate` | Validation benchmark |
| `npm run mcp:ensemble` | Rank fusion experiment |
| `npm run mcp:rejection` | Confidence and rejection evaluation |

Discovery requires a prepared TuxGuitar MCP installation.
Set MCP_SERVER_DIR to its local directory if necessary.

Run embedding benchmarks in a separate terminal while the
embedding server is active.

SMTR measures assisted tool routing, not intrinsic reasoning.
Controlled tool execution is verified in the v0.2/v0.3 MVPs; autonomous execution is not validated.

### SMTR v0.3 — Universal MCP Integration

Two MCP servers, 27 discovered tools, six authorized read-only tools in the universal client. TuxGuitar ping and Filesystem directory discovery and sandbox text reading were verified. Arguments remain rule-based; thresholds are not recalibrated across domains.

Start the embeddings server, configure `mcp_lab/servers.json` for your local TuxGuitar installation, then run `npm run mcp:discover:all` or `npm run mcp:universal` in another terminal. The v0.2 controlled music client remains available via `npm run mcp:chat`.

[Interactive architecture atlas](docs/architecture/index.html) (download and open locally) · [LLM index](llms.txt) · [Agent instructions](AGENTS.md)

[Experimental report](docs/progress/2026-12-19-smtr-lab.md)

## Duodecim Agent Lab

The standalone lab compares Hybrid with a local Laya Open + Hybrid pipeline on two read-only PokéAPI tools. It records model decisions, generated arguments, live tool results, final answers and per-stage latency. [Reproduction and results](apps/duodecim-agent-lab/README.md).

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
| Tensor data  | 216.41 MiB |
| GGUF size    | 229,312,224 bytes |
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

This initial **synthetic** generation measurement exceeded 200 tokens/s by 88.86%. See [interactive chat](#5-interactive-chat) and [NG1 streaming measurements](next_lab/README.md#rendimiento-y-documentos) for separate client measurements.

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

The original WSP experiments used the following constraints. [Session 4](lora_lab/PROGRESS_2026-12-15.md) introduced supervised LoRA as a separate comparison.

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

### DuodecimModel Next Generation · 2026-12-19

Qwen4-35B-A3B supplied local responses to 80 synthetic exercises. Of 68 accepted responses, 60 entered training and eight monitored validation loss. The Mixed and Curriculum pilots each used the same 30 additional replay examples. Hybrid combined Curriculum with 9,344 effective WSP edits. Blend applied those edits after halving the learned update.

| Model | Historical HTTP /100 | S3 coverage | NG1 final /32 | Professional /12 | Synthetic TG256 tok/s |
|---|---:|---:|---:|---:|---:|
| Original | 34 | 31.48% | 2 | 0 | 476.8 |
| WSP V10 | 42 | 46.30% | 1 | 0 | 480.5 |
| Hybrid | 41 | 36.11% | 4 | 0 | 412.1 |

These rows use matched HTTP settings. The earlier CLI scores above have a different baseline. Hybrid repeated all 168 development responses exactly. Three additional passes over V10 on the 32 independent cases gave an exact paired p-value of 0.25. All ten models failed every strict professional case.

Hybrid averaged **412.1 ± 20.4 tok/s** in five synthetic TG256 runs. With 3,709 input tokens, the streaming client measured median generation of **292.9 tok/s**, 1.258 s to first content and only 11 output tokens. Sustained speed on long, correct answers remains open.

On the prepared Windows machine, verify and start the local server with the existing environment.

```powershell
.\.venv\Scripts\python.exe next_lab/launch.py --check
.\.venv\Scripts\python.exe next_lab/launch.py --port 8091
```

The default is Hybrid. Add `--variant v10` to serve the general reference. [Setup and inference](next_lab/RESUME.md) lists the required local assets. [Session log](docs/progress/2026-12-19-next-generation.md) · [All ten models](next_lab/README.md) · [Offline dashboard](next_lab/index.html) · [Paired outcomes](next_lab/paired.json) · [Assisted PDF](next_lab/documents/ejemplo/notas.pdf).

## 9. Local Agent

The [Nano Agent](nano_agent/README.md) and its [Document Engine](nano_agent/DESIGN.md) have a separate evaluation history. The original project targeted the following capabilities.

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

The [NG1 document example](next_lab/documents/ejemplo/notas.md) uses constrained source selection and deterministic rendering. Agent or renderer assistance earns no intrinsic benchmark credit.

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
    s3/
  lora_lab/
  next_lab/
    data/
    documents/
    results/
    suites/
    international/
  mcp_lab/
    datasets/
    results/
  nano_agent/
  docs/progress/
  prompts/
  .gitignore
  LICENSE
  README.md
  ROADMAP.md
  WSP_PROGRESS.md
```

Git contains source code, synthetic data, selected measurements, model hashes and synthetic examples. Weights, adapters, engine binaries, caches, raw runtime logs, backups and Git bundles stay local. See the [artifact inventory](next_lab/RESUME.md#archivos-publicados-y-locales).

## 11. Git Synchronization

Clone `main` for the consolidated NG1, SMTR and international evaluation release.

```powershell
git clone --branch main https://github.com/theduodecim/Duodecim-AILab-SmallLLMs-WSP-LoRA-RAG-MultiModel.git
```

The [progress index](docs/progress/README.md) links each session to its original evidence. The [local setup guide](next_lab/RESUME.md) lists the artifacts needed for inference. Use `npm run public:test` and `npm run public:dashboard` on a prepared Windows checkout to check the evaluation scripts and offline dashboard.

## 12. Roadmap

**[Next Generation findings](docs/progress/2026-12-19-next-generation.md)** · [Design](next_lab/design.md) · [Frozen candidates](next_lab/locked.json) · [Hashes](next_lab/hashes.json)

The next priority is preserving facts, roles and sequence order through the end of a response. Reserve new task families for independent evaluation. Keep the published NG1 final cases for regression testing.

**[Session 4 results](lora_lab/PROGRESS_2026-12-15.md)** · [LoRA dashboard](lora_lab/index.html) · [Protocol](lora_lab/SESSION4_PROTOCOL.md) · [Prompt](prompts/SESSION4.md)

LoRA V1 training, merging and GGUF export completed successfully. The candidate achieved 50.89% coverage, 16/36 strict answers and 429.94 synthetic tokens/s at approximately 229 MB. WSP V10 remains the reference due to historical accuracy and logic regressions. The initial [Session 4 report](SESSION4.md) records the setup blocker. NG1 subsequently included LoRA V1 as a control on new cases.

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
- [X] NG1 independent evaluation after freezing the candidate
- [X] Experimental local agent with tools
- [ ] Demonstrated general improvement over V10 without material regressions
- [ ] Sustained generation at 200+ tokens/s on long, correct answers
- [ ] Alternative inference engine benchmarks

## References

- https://github.com/ggml-org/llama.cpp
- https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF
- https://huggingface.co/LiquidAI/LFM2.5-350M

## Author

Juan Sebastian - DuodecimStudio

Experimental local AI research project.

## Duodecim Studio · 2026-12-20

[Music Lab](apps/duodecim-studio/README.md) is a local one-bar tablature editor with version history, optional llama.cpp and SMTR suggestions, and confirmed TuxGuitar MCP exports. With both npm packages installed, run `npm --prefix apps/duodecim-studio start`. The browser workflow was tested on Windows. Native Tauri 2 verification is pending. [Progress](docs/progress/2026-12-20-studio.md) · [Four phases](ROADMAP.md#duodecim-studio).

### Studio 0.2 · 2026-12-20

[Windows setup and daily use](apps/duodecim-studio/README.md) · [Desktop architecture](apps/duodecim-studio/ARCHITECTURE.md) · [Verification and model observations](docs/progress/2026-12-20-studio-02.md).

Music Lab now supports up to 16 measures, full six- or seven-string editing, local Web Audio playback, a searchable version library and verified GP5 export. The Tauri shell starts the Node backend. Choose WSP V10, experimental Hybrid or offline editing at startup. The executable relies on the configured local research workspace. The installer excludes model weights and inference engines.

### Studio 0.2.1 · Creative workflow

In Creative mode, enter a musical idea and click **Generar fragmento** to replace the editable score. The previous score remains recoverable for one step. Free-text chat and the two-step proposal workflow are available in Experimental mode. [Windows paths and usage](apps/duodecim-studio/README.md).

### Studio 0.2.2 · Musical arrangement

Creative generation now recognizes named power chords and triads, rhythmic values, rests, articulations and repeated motifs. The [Studio guide](apps/duodecim-studio/README.md#componer-desde-la-consigna) describes manual overrides. [Strategy comparison](docs/progress/2026-12-20-studio-022.md) separates model output from deterministic composition.

### Studio 0.2.3 · Export and composition research

Windows Studio offers confirmed GP5 export and launch, persistent folder selection and title cleanup. Guitar phrasing rules and optional model-assisted planning are documented in the [Studio guide](apps/duodecim-studio/README.md). [Controlled Hybrid comparison](docs/progress/2026-12-21-studio-023.md) covers 60 generations, routing, performance, limitations and listening samples. Remote chat and Tavily require separate opt-in configuration.

Studio remote generation now offers cancellation, a configurable 120-second default timeout and per-request model and validation diagnostics. See the [gateway test record](docs/progress/2026-12-21-studio-023.md#remoto-2026-12-22).

### Musical RAG v1 · 2026-12-22

[Musical Knowledge](RAG/README.md) adds optional local retrieval to Studio. The [five-arm pilot](RAG/docs/2026-12-22-musical-rag.md) produced ten verified GP5 files. Hybrid rendered identical bars across its three variants on both prompts. Musical benefit remains unproven.

### Musical RAG v1.1 · 2026-12-22

The [remote experiment](RAG/docs/v11-investigacion.md) compares generation, style profiles, examples, selection, revision and planning with the same ten briefs. Studio production behavior and frozen models are unchanged.

### Studio · Experimental G · 2026-12-22

[Prompt Chaining in Studio](RAG/docs/2026-12-22-studio-g.md) uses the existing Musical RAG index and two remote requests to propose four editable bars for GP5 export. The default generator is unchanged.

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

OpenDots Desktop recupera la instalación guardada, supervisa el arranque y abre la interfaz original directamente en WebView2. La Fase 3.1 verificó la apertura con el ejecutable Windows x64 y una copia aislada de OpenDots. El panel de modelos guarda perfiles con DPAPI, prueba conexiones y aplica cambios al servidor administrado. [Guía de OpenDots Desktop](apps/opendots-desktop/README.md) · [Validación gráfica](docs/progress/2026-12-28-opendots-desktop-phase31.md) · [Fase 4](docs/progress/2026-12-28-opendots-desktop-phase4.md) · [Pruebas locales de Fase 5](docs/progress/2026-12-28-opendots-desktop-phase5.md). El gateway autentica chat y embeddings en una sola instancia de Hybrid. El piloto optativo de hilos locales guarda el historial en SQLite y conserva el proveedor de inferencia elegido por separado. [Piloto de hilos locales y servicios de Fase 5](docs/progress/2026-12-28-opendots-desktop-phase5-local-threads.md). La experiencia de Windows incorpora bandeja, preferencias persistentes e inicio optativo al iniciar sesión. [Fase 6](docs/progress/2026-12-29-opendots-desktop-phase6.md).

La actualización de Preview recuperó la búsqueda y lectura de fuentes públicas en el modo SQLite bajo los permisos del Dot. Los saludos y las instrucciones de respuesta se mantienen en chat. Las llamadas de lectura siguen resolviendo únicamente páginas de espacios autorizados. [Validación y límites de la actualización](docs/progress/2026-12-29-opendots-desktop-preview-update.md).

[Distribución autónoma · fase 1](docs/progress/2026-12-31-opendots-distribution.md) documenta las comprobaciones de recursos y el flujo de CI para el NSIS de la Preview. Esa versión requiere OpenDots y Node con npm externos.

La [fase 2 de distribución](docs/progress/2026-12-31-opendots-managed.md) integra el servidor OpenDots, Node y SQLite en la Preview de Windows x64. [Cómo iniciar el motor incluido](apps/opendots-desktop/README.md#empezar-con-el-motor-incluido). Hybrid + Laya sigue requiriendo los runtimes y modelos del laboratorio.

La [Preview 0.2.1](apps/opendots-desktop/README.md) separa el gateway del instalador. El flujo de Windows ensaya una actualización con preferencias y SQLite sintéticos. [Pruebas de distribución y seguimiento](docs/progress/2026-12-31-opendots-validation.md).

Preview 0.3.2 · El chat muestra las acciones de computadora antes de la respuesta, permite plegarlas y admite tablas GFM. El panel muestra los 30 eventos más recientes primero. Pendiente de validación visual en Windows.
