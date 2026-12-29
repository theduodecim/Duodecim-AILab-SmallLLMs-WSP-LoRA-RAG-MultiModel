[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$ArtifactRoot,
    [string]$PilotNode
)

$ErrorActionPreference = 'Stop'
$root = (Resolve-Path -LiteralPath $ArtifactRoot).Path
$launcher = Join-Path $root 'next_lab/launch.py'
$engine = (Resolve-Path -LiteralPath (Join-Path $root 'engines/llama.cpp/llama-server.exe')).Path
$weights = (Resolve-Path -LiteralPath (Join-Path $root 'models/DuodecimModel-Next-Hybrid.gguf')).Path
$launchPython = (Resolve-Path -LiteralPath (Join-Path $root '.venv/Scripts/python.exe')).Path
$gatewayPython = (Resolve-Path -LiteralPath (Join-Path $root 'apps/duodecim-agent-lab/.venv/Scripts/python.exe')).Path
$gatewayEntry = Join-Path $PSScriptRoot 'gateway_managed.py'
$children = [Collections.Generic.List[object]]::new()

function Read-Listeners([int]$Port) {
    Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue
}

function Assert-TestPortsFree {
    foreach ($port in 8091, 8092, 8093) {
        if (Read-Listeners $port) { throw "Test port $port is already occupied." }
    }
    if (Get-Process -Name llama-server -ErrorAction SilentlyContinue) {
        throw 'An existing llama-server process is running.'
    }
}

function Start-TestChild($Executable, [string[]]$Arguments, $Variables) {
    $info = [Diagnostics.ProcessStartInfo]::new($Executable)
    $info.UseShellExecute = $false
    $info.CreateNoWindow = $true
    $info.RedirectStandardInput = $true
    $info.RedirectStandardOutput = $true
    $info.RedirectStandardError = $true
    $info.WorkingDirectory = $PSScriptRoot
    $info.Environment.Clear()
    $systemNames = 'SystemRoot', 'SystemDrive', 'windir', 'Path', 'UserProfile', 'LocalAppData', 'AppData',
        'TEMP', 'TMP', 'ComSpec', 'PATHEXT', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramW6432', 'ProgramData',
        'CommonProgramFiles', 'CommonProgramFiles(x86)', 'CommonProgramW6432', 'AllUsersProfile',
        'HomeDrive', 'HomePath', 'UserDomain', 'ComputerName', 'Processor_Architecture', 'Number_Of_Processors'
    foreach ($name in $systemNames) {
        $value = [Environment]::GetEnvironmentVariable($name)
        if ($value) { $info.Environment[$name] = $value }
    }
    $info.Environment['PYTHONUTF8'] = '1'
    $info.Environment['PYTHONDONTWRITEBYTECODE'] = '1'
    $info.Environment['HF_HUB_OFFLINE'] = '1'
    $info.Environment['TRANSFORMERS_OFFLINE'] = '1'
    foreach ($item in $Variables.GetEnumerator()) { $info.Environment[$item.Key] = $item.Value }
    foreach ($argument in $Arguments) { $info.ArgumentList.Add($argument) }
    $process = [Diagnostics.Process]::Start($info)
    $child = [pscustomobject]@{
        Process = $process
        Output = $process.StandardOutput.ReadToEndAsync()
        Errors = $process.StandardError.ReadToEndAsync()
    }
    $children.Add($child)
    return $child
}

function Confirm-Listener($Child, [int]$Port) {
    $deadline = [DateTime]::UtcNow.AddSeconds(45)
    do {
        if ($Child.Process.HasExited) {
            $output = @($Child.Errors.Result, $Child.Output.Result) -join [Environment]::NewLine
            $detail = (($output -split '\r?\n') | Where-Object { $_ } | Select-Object -Last 8) -join ' '
            $detail = $detail.Replace($backendKey, '[redacted]').Replace($gatewayKey, '[redacted]')
            throw "The test controller exited before port $Port opened. $detail"
        }
        $listeners = @(Read-Listeners $Port)
        if ($listeners.Count) {
            if ($listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne '127.0.0.1') {
                throw "Unexpected listener on port $Port."
            }
            $owner = Get-CimInstance Win32_Process -Filter ("ProcessId = {0}" -f $listeners[0].OwningProcess)
            for ($parent = $owner; $parent; ) {
                if ($parent.ProcessId -eq $Child.Process.Id) { return $owner }
                if ($parent.CreationDate -lt $Child.Process.StartTime.AddSeconds(-1)) { break }
                $parent = Get-CimInstance Win32_Process -Filter ("ProcessId = {0}" -f $parent.ParentProcessId)
            }
            throw "Port $Port belongs to a process outside this test."
        }
        Start-Sleep -Milliseconds 400
    } while ([DateTime]::UtcNow -lt $deadline)
    throw "Timed out waiting for port $Port."
}

function Invoke-Probe([int]$Port, [string]$Path, $Body, [string]$Key = '', [string]$Origin = '') {
    $method = if ($null -eq $Body) { [Net.Http.HttpMethod]::Get } else { [Net.Http.HttpMethod]::Post }
    $request = [Net.Http.HttpRequestMessage]::new($method, "http://127.0.0.1:$Port$Path")
    if ($Key) { $request.Headers.Authorization = [Net.Http.Headers.AuthenticationHeaderValue]::new('Bearer', $Key) }
    if ($Origin) { [void]$request.Headers.TryAddWithoutValidation('Origin', $Origin) }
    if ($null -ne $Body) {
        $json = ConvertTo-Json -InputObject $Body -Compress -Depth 10
        $request.Content = [Net.Http.StringContent]::new($json, [Text.Encoding]::UTF8, 'application/json')
    }
    try {
        $response = $http.SendAsync($request).GetAwaiter().GetResult()
        try {
            $cors = if ($response.Headers.Contains('Access-Control-Allow-Origin')) {
                $response.Headers.GetValues('Access-Control-Allow-Origin') -join ','
            }
            [pscustomobject]@{ Status = [int]$response.StatusCode; Body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult(); AllowOrigin = $cors }
        } finally { $response.Dispose() }
    } finally { $request.Dispose() }
}

function Assert-Status($Response, [int]$Expected, [string]$Case) {
    if ($Response.Status -ne $Expected) { throw "$Case returned $($Response.Status), expected $Expected." }
}

Assert-TestPortsFree
$backendKey = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$gatewayKey = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
$keyPath = Join-Path $env:LOCALAPPDATA ("opendots-hybrid-{0}.key" -f [guid]::NewGuid().ToString('N'))
$sid = [Security.Principal.WindowsIdentity]::GetCurrent().User
$acl = [Security.AccessControl.FileSecurity]::new()
$acl.SetOwner($sid)
$acl.SetAccessRuleProtection($true, $false)
$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid, 'FullControl', 'Allow'))
$handler = [Net.Http.HttpClientHandler]::new()
$handler.AllowAutoRedirect = $false
$handler.UseProxy = $false
$http = [Net.Http.HttpClient]::new($handler)
$http.Timeout = [TimeSpan]::FromSeconds(12)
$keyCreated = $false
try {
    $file = [IO.FileSystemAclExtensions]::Create([IO.FileInfo]::new($keyPath), 'CreateNew', 'Write', 'None', 4096, 'None', $acl)
    $keyCreated = $true
    try {
        $bytes = [Text.Encoding]::ASCII.GetBytes($backendKey + [char]10)
        $file.Write($bytes, 0, $bytes.Length)
        $file.Flush()
    } finally { $file.Dispose() }
    $createdAcl = Get-Acl -LiteralPath $keyPath
    $rules = @($createdAcl.GetAccessRules($true, $true, [Security.Principal.SecurityIdentifier]))
    if (!$createdAcl.AreAccessRulesProtected -or $rules.Count -ne 1 -or $rules[0].IdentityReference -ne $sid) {
        throw 'The temporary Hybrid credential ACL could not be verified.'
    }

    $hybrid = Start-TestChild $launchPython @($launcher, '--variant', 'Hybrid', '--studio', '--embeddings', '--port', '8093') @{
        LLAMA_ARG_API_KEY_FILE = $keyPath
        LLAMA_ARG_UI = 'false'
        LLAMA_ARG_CORS_ORIGINS = 'localhost'
        LLAMA_ARG_ENDPOINT_SLOTS = 'false'
    }
    $hybridOwner = Confirm-Listener $hybrid 8093
    if ($hybridOwner.ExecutablePath -ne $engine -or !$hybridOwner.CommandLine.Contains($weights) -or
        $hybridOwner.CommandLine -notmatch '--host\s+127\.0\.0\.1\s+--port\s+8093\b' -or
        $hybridOwner.CommandLine -notmatch '--embeddings\b' -or
        $hybridOwner.CommandLine.Contains($backendKey)) {
        throw 'Hybrid process identity or arguments did not match.'
    }

    $readyBy = [DateTime]::UtcNow.AddSeconds(60)
    do {
        if ($hybrid.Process.HasExited) { throw 'Hybrid exited before the model was ready.' }
        $health = Invoke-Probe 8093 '/health' $null $backendKey
        if ($health.Status -eq 200) { break }
        if ($health.Status -ne 503) { throw "Unexpected Hybrid health HTTP $($health.Status)." }
        Start-Sleep -Milliseconds 350
    } while ([DateTime]::UtcNow -lt $readyBy)
    Assert-Status $health 200 'Hybrid model readiness'
    $chat = @{ model = 'DuodecimModel-Next-Hybrid.gguf'; messages = @(@{ role = 'user'; content = 'Respondé OK.' }); max_tokens = 5 }
    $embedding = @{ input = 'Prueba local de autorización' }
    Assert-Status (Invoke-Probe 8093 '/v1/chat/completions' $chat) 401 'Anonymous Hybrid chat'
    Assert-Status (Invoke-Probe 8093 '/v1/embeddings' $embedding 'local') 401 'Symbolic Hybrid key'
    Assert-Status (Invoke-Probe 8093 '/v1/chat/completions' $chat $gatewayKey) 401 'Swapped Hybrid key'
    $vector = Invoke-Probe 8093 '/v1/embeddings' $embedding $backendKey
    Assert-Status $vector 200 'Authenticated embeddings'
    $dimensions = (ConvertFrom-Json $vector.Body).data[0].embedding.Count
    if ($dimensions -ne 1024) { throw 'Unexpected Hybrid embedding dimension.' }
    $cors = Invoke-Probe 8093 '/health' $null '' 'http://example.invalid'
    if ($cors.AllowOrigin) { throw 'Hybrid allowed a foreign browser origin.' }
    $slots = Invoke-Probe 8093 '/slots' $null $backendKey
    if ($slots.Status -notin 404, 501) { throw "Unexpected slots endpoint status $($slots.Status)." }
    Remove-Item -LiteralPath $keyPath
    $keyCreated = $false

    $gatewayArgs = @($gatewayEntry, '--semantic-context')
    if ($PilotNode) {
        $checkpoint = (Resolve-Path -LiteralPath (Join-Path $root 'models/laya-multilingual-d271d5625fc09acfb6e28398584275fdbec9134f')).Path
        $gatewayArgs += @('--checkpoint', $checkpoint)
    } else { $gatewayArgs += '--hybrid-only' }
    $gateway = Start-TestChild $gatewayPython $gatewayArgs @{
        DUODECIM_GATEWAY_TOKEN = $gatewayKey
        DUODECIM_HYBRID_TOKEN = $backendKey
    }
    $gatewayOwner = Confirm-Listener $gateway 8092
    if (!$gatewayOwner.CommandLine.Contains($gatewayEntry) -or
        $gatewayOwner.CommandLine.Contains($gatewayKey) -or $gatewayOwner.CommandLine.Contains($backendKey) -or
        (Read-Listeners 8091)) {
        throw 'Gateway process identity or unified topology did not match.'
    }

    Assert-Status (Invoke-Probe 8092 '/v1/models' $null) 401 'Anonymous gateway catalog'
    Assert-Status (Invoke-Probe 8092 '/v1/models' $null $backendKey) 401 'Swapped gateway key'
    Assert-Status (Invoke-Probe 8092 '/v1/models' $null $gatewayKey 'http://example.invalid') 403 'Browser-origin request'
    $chat.model = 'duodecim-hybrid-laya'
    $reply = Invoke-Probe 8092 '/v1/chat/completions' $chat $gatewayKey
    Assert-Status $reply 200 'Authenticated gateway chat'
    if (!(ConvertFrom-Json $reply.Body).choices[0].message.content) { throw 'Gateway chat returned no text.' }
    [pscustomobject]@{
        HybridPID = $hybridOwner.ProcessId
        GatewayPID = $gatewayOwner.ProcessId
        HybridPort = 8093
        GatewayPort = 8092
        LegacyPortIdle = $true
        PrivateKeyAclVerified = $true
        KeyFileRemovedBeforeGateway = $true
        AnonymousChat = 401
        SymbolicEmbedding = 401
        SwappedKeys = 401
        BrowserOrigin = 403
        ForeignHybridCorsAllowed = $false
        SlotsStatus = $slots.Status
        EmbeddingDimensions = $dimensions
        GatewayChat = 200
    } | ConvertTo-Json -Compress
    if ($PilotNode) {
        $pilotTest = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '../opendots-desktop/tests/local-threads.test.mjs')).Path
        $pilot = Start-TestChild (Resolve-Path -LiteralPath $PilotNode).Path @(
            '--test', '--test-name-pattern', 'real Hybrid', $pilotTest
        ) @{ PHASE5_GATEWAY_TOKEN = $gatewayKey }
        if (!$pilot.Process.WaitForExit(200000)) { throw 'The real local-thread test timed out.' }
        $output = ($pilot.Output.Result + $pilot.Errors.Result).Replace($gatewayKey, '[redacted]').Replace($backendKey, '[redacted]')
        Write-Output $output
        if ($pilot.Process.ExitCode -ne 0) { throw 'The real local-thread test failed.' }
    }
} finally {
    $cleanupError = $null
    try {
        for ($index = $children.Count - 1; $index -ge 0; $index--) {
            $child = $children[$index]
            $process = $child.Process
            try {
                if (!$process.HasExited) {
                    $process.StandardInput.Close()
                    if (!$process.WaitForExit(2500)) {
                        $process.Kill($true)
                        if (!$process.WaitForExit(5000)) { throw 'Owned process did not exit.' }
                    }
                }
                foreach ($stream in $child.Output, $child.Errors) {
                    if (!$stream.Wait(3000)) { throw 'The owned process output did not close.' }
                    if ($stream.Result.Contains($backendKey) -or $stream.Result.Contains($gatewayKey)) {
                        $cleanupError = 'A private credential occurred in test process output.'
                    }
                }
            } catch {
                $cleanupError ??= 'Could not finish cleaning up an owned test process.'
            } finally { $process.Dispose() }
        }
    } finally {
        if ($keyCreated) { Remove-Item -LiteralPath $keyPath }
        $http.Dispose()
    }
    if ($cleanupError) { throw $cleanupError }
}
Assert-TestPortsFree
'Own processes exited, test ports released, credentials absent from process logs.'
