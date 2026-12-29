[CmdletBinding()]
param(
    [Parameter(Mandatory)][int]$LauncherId,
    [Parameter(Mandatory)][ValidateSet('visible', 'minimized', 'background')][string]$Mode,
    [ValidateRange(5, 60)][int]$Seconds = 12
)
$ErrorActionPreference = 'Stop'

function Read-OwnedTree {
    $processes = @(Get-CimInstance Win32_Process)
    $root = $processes | Where-Object ProcessId -eq $LauncherId | Select-Object -First 1
    if (!$root -or $root.Name -ne 'opendots-desktop.exe') {
        throw 'El PID no corresponde al lanzador de OpenDots Desktop.'
    }
    $owned = @{}
    $pending = [Collections.Generic.Queue[object]]::new()
    $pending.Enqueue($root)
    while ($pending.Count) {
        $process = $pending.Dequeue()
        $live = Get-Process -Id $process.ProcessId -ErrorAction SilentlyContinue
        if (!$live) { continue }
        $owned[[int]$process.ProcessId] = [pscustomobject]@{
            Name = $process.Name
            Birth = $process.CreationDate
            CpuSeconds = $live.TotalProcessorTime.TotalSeconds
            RamBytes = $live.WorkingSet64
        }
        foreach ($child in $processes | Where-Object ParentProcessId -eq $process.ProcessId) {
            if ($child.CreationDate -ge $process.CreationDate) { $pending.Enqueue($child) }
        }
    }
    $owned
}

$first = Read-OwnedTree
$timer = [Diagnostics.Stopwatch]::StartNew()
Start-Sleep -Seconds $Seconds
$last = Read-OwnedTree
$elapsed = $timer.Elapsed.TotalSeconds
if ($first.Count -ne $last.Count) { throw 'Cambió el árbol durante la muestra. Repetí con un estado estable.' }
$cpuSeconds = 0.0
foreach ($id in $first.Keys) {
    if (!$last.ContainsKey($id) -or $first[$id].Birth -ne $last[$id].Birth) {
        throw 'Cambió el árbol durante la muestra. Repetí con un estado estable.'
    }
    $cpuSeconds += $last[$id].CpuSeconds - $first[$id].CpuSeconds
}
$gpuBytes = $null
try {
    $counter = Get-Counter '\GPU Process Memory(*)\Dedicated Usage' -ErrorAction Stop
    $gpuBytes = 0
    foreach ($sample in $counter.CounterSamples) {
        if ($sample.InstanceName -match '^pid_(\d+)_' -and $last.ContainsKey([int]$Matches[1])) {
            $gpuBytes += $sample.CookedValue
        }
    }
} catch {
    Write-Verbose 'Windows did not provide the per-process GPU memory counter.'
}
$gpuTotal = $null
$diagnostic = Get-Command nvidia-smi.exe -ErrorAction SilentlyContinue
if ($diagnostic) {
    $reading = & $diagnostic.Source '--query-gpu=memory.used' '--format=csv,noheader,nounits'
    if ($LASTEXITCODE -eq 0) { $gpuTotal = @($reading | ForEach-Object { [int]$_.Trim() }) }
}

[pscustomobject]@{
    mode = $Mode
    seconds = [math]::Round($elapsed, 2)
    processes = $last.Count
    logicalCpus = [Environment]::ProcessorCount
    cpuPercent = [math]::Round(100 * $cpuSeconds / $elapsed / [Environment]::ProcessorCount, 2)
    ramWorkingSetMiB = [math]::Round(($last.Values | Measure-Object RamBytes -Sum).Sum / 1MB, 1)
    launcherWorkingSetMiB = [math]::Round($last[$LauncherId].RamBytes / 1MB, 1)
    webViewWorkingSetMiB = [math]::Round((($last.Values | Where-Object Name -eq 'msedgewebview2.exe' | Measure-Object RamBytes -Sum).Sum) / 1MB, 1)
    hybridWorkingSetMiB = [math]::Round((($last.Values | Where-Object Name -eq 'llama-server.exe' | Measure-Object RamBytes -Sum).Sum) / 1MB, 1)
    vramDedicatedMiB = if ($null -ne $gpuBytes) { [math]::Round($gpuBytes / 1MB, 1) } else { $null }
    gpuDeviceUsedMiB = $gpuTotal
} | ConvertTo-Json -Compress
