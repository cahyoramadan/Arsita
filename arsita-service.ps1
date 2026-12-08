param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet('start', 'stop', 'restart', 'firewall')]
  [string]$Action
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = $PSScriptRoot
$VenvPython = Join-Path $ProjectRoot '.venv\Scripts\python.exe'
$Python = $VenvPython
$PythonExecutable = $VenvPython

if (Test-Path -LiteralPath $VenvPython) {
  try {
    $basePython = & $VenvPython -c "import sys; print(sys._base_executable)"
    if ($LASTEXITCODE -eq 0 -and $basePython) { $PythonExecutable = $basePython.Trim() }
  } catch {
    $Python = $null
  }
}

if (-not $Python -or -not (Test-Path -LiteralPath $PythonExecutable)) {
  $PythonCandidates = @(
    (Join-Path $env:LOCALAPPDATA 'Python\pythoncore-3.15-64\python.exe'),
    (Get-Command 'python.exe' -All -ErrorAction SilentlyContinue |
      Where-Object { $_.Source -and $_.Source -notmatch 'WindowsApps' } |
      Select-Object -First 1 -ExpandProperty Source)
  ) | Where-Object { $_ }

  foreach ($candidate in ($PythonCandidates | Select-Object -Unique)) {
    if (-not (Test-Path -LiteralPath $candidate)) { continue }
    try {
      & $candidate -c "import flask, waitress" | Out-Null
      if ($LASTEXITCODE -eq 0) {
        $Python = [System.IO.Path]::GetFullPath($candidate)
        $PythonExecutable = $Python
        break
      }
    } catch {}
  }
}
$AppData = Join-Path $env:LOCALAPPDATA 'ARSITA'
$ServiceDir = Join-Path $AppData 'service'
$LogDir = Join-Path $AppData 'logs'

$hash = [System.Security.Cryptography.SHA256]::Create()
try {
  $rootBytes = [System.Text.Encoding]::UTF8.GetBytes([System.IO.Path]::GetFullPath($ProjectRoot).ToLowerInvariant())
  $rootHash = ([BitConverter]::ToString($hash.ComputeHash($rootBytes))).Replace('-', '').Substring(0, 12).ToLowerInvariant()
} finally {
  $hash.Dispose()
}

$StateFile = Join-Path $ServiceDir "arsita-$rootHash.json"
$StdoutLog = Join-Path $LogDir "arsita-$rootHash.log"
$StderrLog = Join-Path $LogDir "arsita-$rootHash-error.log"

function Read-ServiceState {
  if (-not (Test-Path -LiteralPath $StateFile)) { return $null }
  try { return Get-Content -LiteralPath $StateFile -Raw | ConvertFrom-Json }
  catch {
    Remove-Item -LiteralPath $StateFile -Force
    return $null
  }
}

function Test-ServiceProcess($process) {
  if (-not $process -or -not $process.ExecutablePath -or -not $process.CommandLine) { return $null }
  $expectedPython = [System.IO.Path]::GetFullPath($PythonExecutable)
  $venvPython = [System.IO.Path]::GetFullPath($Python)
  $actualPython = [System.IO.Path]::GetFullPath($process.ExecutablePath)
  if (-not $actualPython.Equals($expectedPython, [System.StringComparison]::OrdinalIgnoreCase) -and
      -not $actualPython.Equals($venvPython, [System.StringComparison]::OrdinalIgnoreCase)) { return $null }
  if ($process.CommandLine -notmatch '(?i)-m\s+waitress\b.*--listen=0\.0\.0\.0:5000\b.*--call\s+backend\.app:create_app\b') { return $null }
  return $process
}

function Get-ServiceProcess($ProcessId) {
  if (-not $ProcessId -or $ProcessId -lt 1) { return $null }
  $process = Get-CimInstance Win32_Process -Filter "ProcessId = $ProcessId" -ErrorAction SilentlyContinue
  return (Test-ServiceProcess $process)
}

function Find-ServiceProcess {
  return (Find-ServiceProcesses | Select-Object -First 1)
}

function Find-ServiceProcesses {
  $expectedPython = [System.IO.Path]::GetFullPath($PythonExecutable)
  $venvPython = [System.IO.Path]::GetFullPath($Python)
  $pattern = '(?i)-m\s+waitress\b.*--listen=0\.0\.0\.0:5000\b.*--call\s+backend\.app:create_app\b'
  $found = @()
  foreach ($process in (Get-CimInstance Win32_Process -ErrorAction SilentlyContinue)) {
    if (-not $process.ExecutablePath -or -not $process.CommandLine) { continue }
    $actualPython = [System.IO.Path]::GetFullPath($process.ExecutablePath)
    $isPython = $actualPython.Equals($expectedPython, [System.StringComparison]::OrdinalIgnoreCase) -or
      $actualPython.Equals($venvPython, [System.StringComparison]::OrdinalIgnoreCase)
    if ($isPython -and $process.CommandLine -match $pattern) {
      $found += $process
    }
  }
  return $found
}

function Save-ServiceState($ProcessId) {
  @{ pid = [int]$ProcessId; project = $ProjectRoot } | ConvertTo-Json | Set-Content -LiteralPath $StateFile -Encoding UTF8
}

function Get-LanAddresses {
  $route = Get-NetRoute -AddressFamily IPv4 -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |
    Sort-Object RouteMetric | Select-Object -First 1
  if ($route) {
    $addresses = @(Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $route.InterfaceIndex -AddressState Preferred -ErrorAction SilentlyContinue |
      Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' } |
      Select-Object -ExpandProperty IPAddress -Unique)
    if ($addresses.Count -gt 0) { return $addresses }
  }
  return @(Get-NetIPAddress -AddressFamily IPv4 -AddressState Preferred -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' } |
    Select-Object -ExpandProperty IPAddress -Unique)
}

function Test-ServiceReady {
  try {
    $response = Invoke-WebRequest -Uri 'http://127.0.0.1:5000/api/me' -UseBasicParsing -TimeoutSec 2
    return $response.StatusCode -eq 200
  } catch { return $false }
}

function Stop-Arsita {
  $state = Read-ServiceState
  $processes = @(Find-ServiceProcesses)
  if ($state) {
    $stateProcess = Get-ServiceProcess $state.pid
    if ($stateProcess -and -not ($processes.ProcessId -contains $stateProcess.ProcessId)) { $processes += $stateProcess }
  }
  if ($processes.Count -eq 0) {
    Remove-Item -LiteralPath $StateFile -Force -ErrorAction SilentlyContinue
    if ($state) { Write-Host 'Catatan proses lama dibersihkan; tidak ada proses ARSITA yang cocok untuk dihentikan.' }
    else { Write-Host 'ARSITA tidak sedang berjalan.' }
    return $true
  }

  $processIds = @($processes | Select-Object -ExpandProperty ProcessId -Unique)
  foreach ($processId in $processIds) {
    if (Get-ServiceProcess $processId) { Stop-Process -Id $processId -Force }
  }
  for ($i = 0; $i -lt 20; $i++) {
    if (@(Find-ServiceProcesses).Count -eq 0) { break }
    Start-Sleep -Milliseconds 250
  }
  if (@(Find-ServiceProcesses).Count -gt 0) {
    Write-Error 'Proses ARSITA belum berhenti.'
    return $false
  }

  Remove-Item -LiteralPath $StateFile -Force -ErrorAction SilentlyContinue
  Write-Host 'ARSITA berhasil dihentikan.'
  return $true
}

function Start-Arsita {
  if (-not (Test-Path -LiteralPath $Python)) {
    Write-Error "Python proyek tidak ditemukan: $Python"
    return $false
  }

  $state = Read-ServiceState
  $runningProcess = if ($state) { Get-ServiceProcess $state.pid } else { $null }
  if (-not $runningProcess) { $runningProcess = Find-ServiceProcess }
  if ($runningProcess) {
    if (Test-ServiceReady) {
      Save-ServiceState $runningProcess.ProcessId
      Write-Host 'ARSITA sudah berjalan.'
      Write-Host 'Alamat di komputer host: http://127.0.0.1:5000'
      foreach ($ip in (Get-LanAddresses)) { Write-Host "Alamat untuk perangkat di jaringan kantor: http://${ip}:5000" }
      return $true
    }
    Write-Error "Proses ARSITA dengan PID $($runningProcess.ProcessId) masih berjalan tetapi web belum merespons. Jalankan aksi stop, lalu start kembali."
    return $false
  }
  if ($state) { Remove-Item -LiteralPath $StateFile -Force -ErrorAction SilentlyContinue }

  New-Item -ItemType Directory -Path $ServiceDir, $LogDir -Force | Out-Null
  $process = Start-Process -FilePath $Python `
    -ArgumentList '-m waitress --listen=0.0.0.0:5000 --call backend.app:create_app' `
    -WorkingDirectory $ProjectRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $StdoutLog -RedirectStandardError $StderrLog
  Save-ServiceState $process.Id

  for ($i = 0; $i -lt 40; $i++) {
    $runningProcess = Find-ServiceProcess
    if ($runningProcess -and (Test-ServiceReady)) {
      Save-ServiceState $runningProcess.ProcessId
      Write-Host 'ARSITA berjalan di latar belakang.'
      Write-Host 'Alamat di komputer host: http://127.0.0.1:5000'
      foreach ($ip in (Get-LanAddresses)) { Write-Host "Alamat untuk perangkat di jaringan kantor: http://${ip}:5000" }
      Write-Host "Log: $StdoutLog"
      return $true
    }
    Start-Sleep -Milliseconds 500
  }

  foreach ($runningProcess in (Find-ServiceProcesses)) {
    Stop-Process -Id $runningProcess.ProcessId -Force
  }
  Remove-Item -LiteralPath $StateFile -Force -ErrorAction SilentlyContinue
  Write-Host 'ARSITA gagal menyala. Periksa log berikut:'
  if (Test-Path -LiteralPath $StderrLog) { Get-Content -LiteralPath $StderrLog -Tail 20 | ForEach-Object { Write-Host $_ } }
  if (Test-Path -LiteralPath $StdoutLog) { Get-Content -LiteralPath $StdoutLog -Tail 20 | ForEach-Object { Write-Host $_ } }
  return $false
}

function Set-ArsitaFirewallRule {
  $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
  $principal = New-Object Security.Principal.WindowsPrincipal($identity)
  if (-not $principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    Write-Error 'Jalankan PowerShell sebagai Administrator untuk menambahkan aturan firewall.'
    return $false
  }

  $displayName = 'ARSITA web (LAN, TCP 5000)'
  if (Get-NetFirewallRule -DisplayName $displayName -ErrorAction SilentlyContinue) {
    Remove-NetFirewallRule -DisplayName $displayName
  }
  New-NetFirewallRule -DisplayName $displayName -Direction Inbound -Action Allow `
    -Protocol TCP -LocalPort 5000 -RemoteAddress LocalSubnet -Profile Public | Out-Null
  Write-Host 'Firewall mengizinkan ARSITA dari subnet lokal pada profil Public (TCP 5000).'
  return $true
}

switch ($Action) {
  'start' {
    if (-not (Start-Arsita)) { exit 1 }
  }
  'stop' {
    if (-not (Stop-Arsita)) { exit 1 }
  }
  'restart' {
    if (-not (Stop-Arsita)) { exit 1 }
    if (-not (Start-Arsita)) { exit 1 }
  }
  'firewall' {
    if (-not (Set-ArsitaFirewallRule)) { exit 1 }
  }
}
