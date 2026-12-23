$ErrorActionPreference = 'Stop'

$python = Join-Path $PSScriptRoot '.venv/Scripts/python.exe'
if (!(Test-Path -LiteralPath $python)) {
    py -3.12 -m venv (Join-Path $PSScriptRoot '.venv')
    if ($LASTEXITCODE) { throw 'Could not create the Python 3.12 environment.' }
}
& $python -m pip install --disable-pip-version-check -r (Join-Path $PSScriptRoot 'requirements.txt')
if ($LASTEXITCODE) { throw 'Could not install the Laya runtime.' }

$revision = 'd271d5625fc09acfb6e28398584275fdbec9134f'
$hub = "https://huggingface.co/convaiinnovations/laya-multilingual/resolve/$revision"
$root = Split-Path (Split-Path $PSScriptRoot)
$checkpoint = Join-Path $root "models/laya-multilingual-$revision"
$files = @(
    'config.json', 'rl_agent_config.json', 'encoder/config.json',
    'tokenizer/tokenizer.json', 'tokenizer/tokenizer_config.json', 'model.safetensors'
)
foreach ($file in $files) {
    $target = Join-Path $checkpoint $file
    if (Test-Path -LiteralPath $target) { continue }
    New-Item -ItemType Directory -Force (Split-Path $target) | Out-Null
    curl.exe --fail --location --silent --show-error --retry 2 "$hub/$file" -o "$target.part"
    if ($LASTEXITCODE) { throw "Could not download $file." }
    Move-Item -LiteralPath "$target.part" -Destination $target
}
