# Smoke-test the NSIS output on an ephemeral CI runner, with no global Node on PATH.
$ErrorActionPreference = 'Stop'
$PSNativeCommandUseErrorActionPreference = $true
$dir = Join-Path $env:CARGO_TARGET_DIR 'x86_64-pc-windows-msvc/release/bundle/nsis'
$installer = @(Get-ChildItem -LiteralPath $dir -File -Filter '*.exe')
if ($installer.Count -ne 1) { throw 'Expected one installer' }
$install = Join-Path $env:RUNNER_TEMP 'OpenDots Desktop Test'
if (Test-Path $install) { throw 'Expected an empty installation target' }
function Install-Preview($exe, $flags) {
    $result = Start-Process -FilePath $exe -ArgumentList "/S $flags /D=$install" -Wait -PassThru
    if ($result.ExitCode -ne 0) { throw "NSIS failed ($($result.ExitCode))" }
}
Install-Preview "$env:RUNNER_TEMP/previous.exe" ''
$managed = Join-Path $install 'duodecim-managed'
$node = Join-Path $managed 'runtime/node.exe'
$gateway = Join-Path $install 'apps/duodecim-agent-lab/gateway_managed.py'
if (!(Test-Path $gateway)) { throw 'Missing previous gateway fixture' }
$data = Join-Path $env:LOCALAPPDATA 'OpenDots Desktop'
if (Test-Path $data) { throw 'Expected a clean CI profile' }
New-Item -ItemType Directory -Path "$data/threads/bundled" | Out-Null
$env:OD_TEST_DB = "$data/threads/bundled/pilot.sqlite"
$preferences = "$data/desktop-preferences.json"
'{"notifications":false}' | Set-Content $preferences
& $node tests/upgrade-db.mjs seed
$before = (Get-FileHash $preferences).Hash
Install-Preview $installer[0].FullName '/UPDATE'
if (Test-Path $gateway) { throw 'External gateway unexpectedly installed' }
if ((Get-FileHash $preferences).Hash -ne $before) { throw 'Preferences changed' }
& $node tests/upgrade-db.mjs verify
foreach ($file in @('opendots-desktop.exe',
                    'duodecim-managed/.opendots-installed','duodecim-managed/runtime/LICENSE',
                    'duodecim-managed/opendots/LICENSE','duodecim-managed/LICENSE-Duodecim')) {
    if (!(Test-Path -LiteralPath (Join-Path $install $file) -PathType Leaf)) { throw "Missing $file" }
}
$env:PATH = "$env:SystemRoot\System32;$env:SystemRoot"
if (Get-Command node.exe -ErrorAction SilentlyContinue) { throw 'Node unexpectedly available on PATH' }
$env:OPENDOTS_ISOLATED_ROOT = Join-Path $managed 'opendots'
& $node scripts/check-resources.mjs standalone $managed
& $node --test tests/local-threads.test.mjs

# The supervisor locates the runtime relative to its own executable. Copy the
# test harness beside the installed app only on this throw-away CI machine.
$tests = @(Get-ChildItem -LiteralPath "$env:CARGO_TARGET_DIR/debug" -File -Recurse -Filter 'opendots_desktop-*.exe')
if ($tests.Count -ne 1) { throw 'Expected one Desktop test binary' }
$harness = Join-Path $install 'supervisor-test.exe'
Copy-Item -LiteralPath $tests[0].FullName -Destination $harness
$case = 'supervisor::tests::installed_backend_uses_private_sqlite_and_stops'
if ((& $harness --list --ignored --exact $case) -notcontains "${case}: test") {
    throw 'Installed supervisor test is missing'
}
& $harness --ignored --exact $case

# Run the installed uninstaller in place so the exit status covers cleanup.
Remove-Item -LiteralPath $harness
$dbHash = (Get-FileHash $env:OD_TEST_DB).Hash
$timer = [Diagnostics.Stopwatch]::StartNew()
$result = Start-Process -FilePath "$install/uninstall.exe" -ArgumentList "/S _?=$install" -Wait -PassThru
$timer.Stop()
if ($result.ExitCode -ne 0) { throw "Uninstall failed ($($result.ExitCode))" }
if ((Test-Path $managed) -or (Test-Path "$install/opendots-desktop.exe")) { throw 'Program files remain' }
if ((Get-FileHash $env:OD_TEST_DB).Hash -ne $dbHash) { throw 'Uninstall changed SQLite' }
if ((Get-FileHash $preferences).Hash -ne $before) { throw 'Uninstall changed preferences' }
Write-Output "Uninstall verified in $($timer.ElapsedMilliseconds) ms, SQLite and preferences unchanged"
