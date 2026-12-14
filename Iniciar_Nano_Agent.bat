@echo off
cd /d "%~dp0"

start "Duodecim LLM" engines\llama.cpp\llama-server.exe -m "models\Duodecim-LFM-350M-WSP-v10.gguf" -ngl 99 -fa on -c 2048 -np 1 --host 127.0.0.1 --port 8097

start "Nano Agent" py "..\small_llm_agent\nano_agent\web.py" --model-port 8097 --port 8098

timeout /t 5 /nobreak >nul
start http://127.0.0.1:8098
