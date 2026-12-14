# Duodecim Nano Agent — experimental v0

One local LLM, one request per natural-language turn, standard-library Python only. No second LLM, no shell, no deletion, no overwrite, no editing yet. The model proposes JSON; Python validates and executes. Writes require explicit confirmation. The workspace is fixed to agent_workspace in this checkout. The model cannot change it.

## Run separately from the WSP experiment

From the original repository, create a separate worktree (no checkout of the active WSP files):

    git fetch origin
    git worktree add --detach ..\small_llm_agent origin/feat/nano-agent
    cd ..\small_llm_agent
    py -m unittest discover -s nano_agent -v

These unit tests do not use the GPU. Run inference only after WSP benchmarks finish to avoid competition for GPU resources.

Terminal 1, in the separate worktree:

    & "..\small_llm_test\engines\llama.cpp\llama-server.exe" -m "..\small_llm_test\models\LFM2.5-350M-Q4_K_M.gguf" -ngl 99 -fa on -c 2048 -np 1 --host 127.0.0.1 --port 8097

To use WSP v1, replace the model path with:

    ..\small_llm_test\models\Duodecim-LFM-350M-WSP-v1.gguf

The local server is intentionally manual; do not expose its port to the network. Terminal 2, same worktree:

    py .\nano_agent\agent.py

Example prompts: Hola; Crea hello.txt con exactamente Hola; Crea index.html con Hello World y CSS moderno; Lista los archivos; /calc 100-(100*0.20)+50. Type SI after checking the proposed write. /exit closes the agent. Close the server manually with Ctrl+C.

## Acceptance benchmark

    py .\nano_agent\agent.py --benchmark

Dry-run: no file writes and no confirmations. Reports route/argument correctness, generation speed, wall time. Preliminary acceptance requires 7/7 cases and at least two correct generations of >=64 tokens, all measured correct long responses >=200 t/s. Run separately with original and WSP v1 on the same engine and idle GPU. This is a small smoke benchmark, not an exhaustive validation. Speed may fall with JSON constraints, short responses or contention. No guarantee of 200 t/s until measured. No streaming in v0: complete JSON is validated before execution.

## Safety limits

Relative ASCII paths only; limited extensions and file sizes; traversal, Windows device names, alternate data streams, symlinks, reparse points and hardlinks are rejected. Existing files are never overwritten (exclusive create). Read results are printed as data, never fed automatically to the model. Generated HTML/JS is never automatically opened or executed. Inspect before use. No API keys, remote services, or automatic command execution.

This is an application-level allowlist, not an OS security boundary. A concurrent hostile local process changing filesystem paths could cause a race; use a dedicated restricted OS account/ACL or container for adversarial isolation. The tests include link checks (may be skipped when Windows does not grant symlink privilege). Do not place secrets in the workspace. User can still write outside the workspace manually; the agent cannot request that. Models, engines and generated workspace files are not committed.

## WSP integration

V1 reportedly reached 40% development accuracy versus 35% in the contemporaneous CLI control, and 50% instruction accuracy vs 25%; server-based confirmation and independent validation remain pending. The Nano Agent is separate from weight modification, and its success must be measured separately. No changes to main, benchmark datasets or model weights.


## Browser interface — Chat / Agent

The existing llama.cpp web UI is not modified. This standalone local client uses the same already-running llama-server and the same safe_tools runtime. From the agent worktree, after updating to the latest feat/nano-agent commit:

    py -m unittest discover -s nano_agent -v
    py .\nano_agent\web.py --model-port 8097 --port 8098

Open http://127.0.0.1:8098 (use 127.0.0.1, not localhost). If the already running llama-server uses 8080 or another port, substitute that number for --model-port. Do not start a second model. If no server is running, use the server command above first.

Chat mode sends ordinary single-turn text. Agent mode makes one schema-constrained request or handles direct arithmetic without inference. File writes must be previewed and explicitly confirmed in the browser. Confirmation uses an expiring single-use token and cannot change the requested path or content. Only the actual tool result is reported as executed. All generated text is displayed as text, never rendered as HTML. No automatic execution, editing, deletion or overwrite. Web server is loopback-only and uses host/origin and CSRF checks. Application-level isolation limitations still apply. No persistent conversation context in v0; the visible history is just a display log. No streaming yet.

Generation metrics are reported from llama-server when available, with wall latency separately. Measure the existing dry-run acceptance benchmark on an idle GPU before claiming >=200 tok/s in Agent mode. The web tests mock the model and exercise the confirmation flow and local HTTP security; no GPU is needed. If local networking is blocked by the execution environment, run from the normal PowerShell terminal.

## Tool schema correction

Each action now has its own exact JSON schema branch (oneOf), with all necessary fields required and unrelated fields prohibited. The Python allowlist is unchanged. Invalid model output is shown as a bounded escaped diagnostic rather than executed. There are no extra inference calls or automatic retries. Run the tests and then try Agent mode with a simple file request. Real tool selection and throughput still need local measurement.


## Document Engine v1 — PDF

Design profiles: educativo (blue teaching summary), tecnico (warm technical guide), ejecutivo (navy/sky, print-friendly). See DESIGN.md for evidence and limitations.

Install the optional PDF dependency explicitly:

    py -m pip install -r .\nano_agent\requirements-pdf.txt
    py -m unittest discover -s nano_agent -v

Generate three deterministic design samples (not LLM tests; no GPU needed):

    py .\nano_agent\pdf_demo.py

Restart only web.py after updating, keep llama-server running. In Agent mode try:

    Crea un PDF educativo llamado ia.pdf titulado Introducción a la IA, con dos secciones, un concepto clave, una tabla de dos columnas y un consejo.

Confirm the preview. The PDF is in agent_workspace. If a model output is invalid, no file is created. The model's facts and formatting may still be wrong. All content is escaped; no external resources. Existing PDFs cannot be overwritten. Creation uses one inference and CPU rendering; 200 tok/s is a target, not a verified PDF-mode benchmark. This initial version is for short documents, not arbitrary-length reports.

### Assisted PDF routing
Direct affirmative PDF requests use a narrow application router. The model receives a title/content schema, while the application sets a simple relative filename and style. No additional inference. The UI labels assisted PDF routing; the raw model benchmark bypasses it. This improves tool usability, not model intelligence. Existing path validation and confirmation remain mandatory. Invalid model output is rejected.
