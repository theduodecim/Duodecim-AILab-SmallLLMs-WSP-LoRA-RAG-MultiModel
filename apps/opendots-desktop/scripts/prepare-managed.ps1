# Only run in a clean Windows x64 CI workspace. No source or runtime is committed.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$revision = '2f2884dfddc668e0496c0dc22707843fbc6292e7'
$node = 'node-v24.24.0-win-x64'
$digest = '97cde0e6f2bfc44422cdb37ea507ca06f257b8bd70852ee532d44684e46561fc'
$app = Split-Path $PSScriptRoot
$work = Join-Path $env:RUNNER_TEMP 'od-build'
$source = Join-Path $work 'src'
$stage = Join-Path $work 'stage'
$backend = Join-Path $stage 'opendots'
$runtime = Join-Path $stage 'runtime'
$archive = Join-Path $app '.local/duodecim-managed.tar.gz'
if ((Test-Path $work) -or (Test-Path $archive)) { throw 'Use a fresh staging directory' }
New-Item -Type Directory -Path $source,$backend,$runtime | Out-Null
New-Item -Type Directory -Path (Split-Path $archive) -Force | Out-Null

rustc --edition=2021 -O "$app/src-tauri/installer/cleanup.rs" -o "$app/.local/cleanup.exe"

# LF is required for the patch against the pinned upstream Git blobs.
$patch = Join-Path $work 'local.patch'
(Get-Content -Raw "$app/patches/opendots-2f2884d-local-threads.patch").Replace("`r`n","`n") |
    Set-Content -NoNewline -Encoding utf8NoBOM $patch
git init --quiet $source
git -C $source config core.autocrlf false
git -C $source fetch --quiet --no-tags --depth=1 https://github.com/CopilotKit/OpenDots.git $revision
git -C $source checkout --quiet --detach FETCH_HEAD
if ((git -C $source rev-parse HEAD) -ne $revision) { throw 'Unexpected OpenDots revision' }
git -C $source apply --check --index $patch
git -C $source apply --index $patch
Push-Location $source
try {
    npm ci --ignore-scripts --no-audit --no-fund
    npm run build
    Copy-Item -Path 'dist','package.json','package-lock.json','LICENSE' -Destination $backend -Recurse
    $bot = New-Item -Type Directory -Path (Join-Path $backend 'openbot')
    Copy-Item -Path 'compose.computers.yml','deployment',"$app/scripts/openbot.mjs","$app/scripts/desktop.yml" -Destination $bot.FullName -Recurse
    New-Item -Type File -Path (Join-Path $bot.FullName 'desktop.env') | Out-Null
} finally { Pop-Location }
Push-Location $backend
try {
    npm ci --omit=dev --ignore-scripts --no-bin-links --no-audit --no-fund
    git -C $source diff --exit-code HEAD -- package.json package-lock.json
} finally { Pop-Location }

$zip = Join-Path $work 'node.zip'
Invoke-WebRequest "https://nodejs.org/dist/v24.24.0/$node.zip" -OutFile $zip
if ((Get-FileHash $zip -Algorithm SHA256).Hash -ne $digest) { throw 'Unexpected Node archive hash' }
tar.exe -xf $zip -C $runtime --strip-components 1 --exclude "$node/node_modules/npm/.npmrc" "$node/node.exe" "$node/LICENSE" "$node/node_modules/npm"
Copy-Item "$app/../../LICENSE" "$stage/LICENSE-Duodecim"
node "$app/scripts/check-resources.mjs" standalone $stage
$identity = & "$runtime/node.exe" -p 'process.platform + "/" + process.arch + "/" + process.version'
if ($identity -ne 'win32/x64/v24.24.0') { throw 'Unexpected Node target or version' }
& "$runtime/node.exe" "$runtime/node_modules/npm/bin/npm-cli.js" --version
& "$runtime/node.exe" "$app/scripts/archive-managed.cjs" $stage $archive
