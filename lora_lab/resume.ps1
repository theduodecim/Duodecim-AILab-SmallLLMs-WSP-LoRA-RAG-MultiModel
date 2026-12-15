# Run from an ordinary local PowerShell on Windows with native dependency access.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $root
$work = Join-Path $root 'benchmarks\session4'
$env:TEMP = Join-Path $work 'tmp'
$env:TMP = $env:TEMP
$env:HF_HOME = Join-Path $work 'hf'
$env:PIP_CACHE_DIR = Join-Path $work 'pip'
$env:CUDA_CACHE_PATH = Join-Path $root 'benchmarks\cuda-cache'
$env:PYTHONUTF8 = '1'
$env:PYTHONDONTWRITEBYTECODE = '1'
New-Item -ItemType Directory -Force -Path $env:TEMP | Out-Null
$python = Join-Path $root '.venv\Scripts\python.exe'
function Invoke-SessionFourCommand {
    param([string]$Executable, [string[]]$Arguments)
    & $Executable @Arguments
    if ($LASTEXITCODE -ne 0) { throw "Failed $Executable $Arguments ($LASTEXITCODE)" }
}
function Invoke-SessionFourPython {
    Invoke-SessionFourCommand $python $args
}
if (!(Test-Path -LiteralPath $python)) {
    Invoke-SessionFourCommand 'py' @('-3.12','-m','venv','.venv')
}
Invoke-SessionFourPython '-c' 'import sys;assert sys.version_info[:2]==(3,12) and sys.prefix!=sys.base_prefix'
Invoke-SessionFourCommand 'nvidia-smi' @('--query-gpu=name,memory.free,compute_cap','--format=csv')
Invoke-SessionFourPython 'lora_lab/check_data.py'
Invoke-SessionFourPython 'lora_lab/native.py'
Invoke-SessionFourPython '-m' 'pip' 'install' '--index-url' 'https://download.pytorch.org/whl/cu126' 'torch==2.7.1+cu126'
Invoke-SessionFourPython '-m' 'pip' 'install' '-r' 'lora_lab/requirements.txt'
Invoke-SessionFourPython '-m' 'pip' 'check'
Invoke-SessionFourPython 'lora_lab/train_local.py' 'smoke'
Invoke-SessionFourPython 'lora_lab/train_local.py' 'v1'
Invoke-SessionFourPython 'lora_lab/native_eval.py'
# Independent CPU conversion environment, same source revision as the inference binaries.
$src = Join-Path $work 'llama.cpp'
$cpu = Join-Path $work 'converter-env\Scripts\python.exe'
if (!(Test-Path -LiteralPath $src)) {
    Invoke-SessionFourCommand 'git' @('clone','--branch','b12977','--depth','1','--single-branch','https://github.com/ggml-org/llama.cpp.git',$src)
}
if ((git -C $src rev-parse HEAD) -ne '1579b02545274244eb159d204218d8dfab37baf0') {throw 'Converter revision mismatch'}
if (!(Test-Path -LiteralPath $cpu)) {
    Invoke-SessionFourPython '-m' 'venv' (Join-Path $work 'converter-env')
}
Invoke-SessionFourCommand $cpu @('-m','pip','install','-r',(Join-Path $src 'requirements\requirements-convert_hf_to_gguf.txt'))
foreach ($name in @('native','v1')) {
    Invoke-SessionFourPython 'lora_lab/export_local.py' $name
    Invoke-SessionFourPython 'lora_lab/evaluate_local.py' $name
    Invoke-SessionFourPython 'lora_lab/probes.py' $name
    Invoke-SessionFourPython 'lora_lab/internal.py' $name
    Invoke-SessionFourPython 'lora_lab/report.py'
}
Write-Output 'Development complete. Review the frozen decision before writing new final items.'
