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
