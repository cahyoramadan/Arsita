param(
  [Parameter(Mandatory = $true, Position = 0)]
  [ValidateSet('start', 'stop', 'restart', 'firewall', 'check', 'setup')]
  [string]$Action
)

$ErrorActionPreference = 'Stop'
$ProjectRoot = $PSScriptRoot
$VenvPython = Join-Path $ProjectRoot '.venv\Scripts\python.exe'
$RequirementsFile = Join-Path $ProjectRoot 'backend\requirements.txt'
$FrontendIndex = Join-Path $ProjectRoot 'frontend\dist\index.html'

function Get-ConfigValue([string]$Name) {
  $envVal = [Environment]::GetEnvironmentVariable($Name)
  if (-not [string]::IsNullOrWhiteSpace($envVal)) { return $envVal.Trim() }
  $envFile = Join-Path $ProjectRoot '.env'
  if (-not (Test-Path -LiteralPath $envFile)) { return '' }
  foreach ($line in (Get-Content -LiteralPath $envFile -ErrorAction SilentlyContinue)) {
    if ($line -match "^\s*$([regex]::Escape($Name))\s*=\s*(.*)$") {
      $val = $Matches[1].Trim()
      if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
        $val = $val.Substring(1, $val.Length - 2)
      }
      return $val.Trim()
    }
  }
  return ''
}

function Get-ArsitaPort {
  $raw = Get-ConfigValue 'ARSITA_PORT'
  $parsed = 0
  if ($raw -and [int]::TryParse($raw, [ref]$parsed) -and $parsed -ge 1 -and $parsed -le 65535) {
    return $parsed
  }
  return 5000
}

function Get-PythonCandidates {
  $list = New-Object System.Collections.Generic.List[string]
  foreach ($cmd in (Get-Command 'python.exe' -All -ErrorAction SilentlyContinue)) {
    if ($cmd.Source -and $cmd.Source -notmatch 'WindowsApps') { $list.Add($cmd.Source) }
  }
  $pyLauncher = Get-Command 'py.exe' -ErrorAction SilentlyContinue
  if ($pyLauncher) {
    try {
      foreach ($line in (& $pyLauncher.Source -0p 2>$null)) {
        if ($line -match '([A-Za-z]:\\.+?python\.exe)\s*$') {
          $list.Add($Matches[1].Trim())
        }
      }
    } catch {}
  }
  $globRoots = @(
    (Join-Path $env:LOCALAPPDATA 'Python\pythoncore-*\python.exe'),
    (Join-Path $env:LOCALAPPDATA 'Programs\Python\Python*\python.exe'),
    'C:\Program Files\Python*\python.exe'
  )
  foreach ($pattern in $globRoots) {
    foreach ($item in (Get-Item $pattern -ErrorAction SilentlyContinue | Sort-Object FullName -Descending)) {
      $list.Add($item.FullName)
    }
  }
  return @($list | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -Unique)
}

function Test-PythonRuns([string]$ExePath, [string]$Snippet) {
  if (-not $ExePath -or -not (Test-Path -LiteralPath $ExePath)) { return $false }
  try {
    & $ExePath -c $Snippet *> $null
    return $LASTEXITCODE -eq 0
  } catch {
    return $false
  }
}

$Python = $null
$PythonExecutable = $null
$AnyWorkingPython = $null

if (Test-Path -LiteralPath $VenvPython) {
  try {
    $basePython = & $VenvPython -c "import sys; print(sys._base_executable)" 2>$null
    if ($LASTEXITCODE -eq 0 -and $basePython) {
      $AnyWorkingPython = $VenvPython
      if (Test-PythonRuns $VenvPython "import flask, waitress, dotenv") {
        $Python = [System.IO.Path]::GetFullPath($VenvPython)
        $PythonExecutable = [System.IO.Path]::GetFullPath($basePython.Trim())
      }
    }
  } catch {}
}

if (-not $Python) {
  foreach ($candidate in (Get-PythonCandidates)) {
    if (-not $AnyWorkingPython -and (Test-PythonRuns $candidate "import sys")) {
      $AnyWorkingPython = [System.IO.Path]::GetFullPath($candidate)
    }
    if (Test-PythonRuns $candidate "import flask, waitress, dotenv") {
      $Python = [System.IO.Path]::GetFullPath($candidate)
      $realExe = (& $candidate -c "import sys; print(sys.executable)" 2>$null | Out-String).Trim()
      $PythonExecutable = if ($realExe -and (Test-Path -LiteralPath $realExe)) { [System.IO.Path]::GetFullPath($realExe) } else { $Python }
      break
    }
  }
}

$Port = Get-ArsitaPort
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

function Get-LibpqDirectories {
  $dirs = New-Object System.Collections.Generic.List[string]
  $fixed = @(
    'C:\Program Files\pgAdmin 4\runtime',
    (Join-Path $env:LOCALAPPDATA 'Programs\pgAdmin 4\runtime')
  )
  foreach ($d in $fixed) {
    if (Test-Path -LiteralPath (Join-Path $d 'libpq.dll')) { $dirs.Add($d) }
  }
  $globs = @(
    'C:\Program Files\PostgreSQL\*\bin',
    'C:\Program Files (x86)\PostgreSQL\*\bin'
  )
  foreach ($pattern in $globs) {
    foreach ($dir in (Get-Item $pattern -ErrorAction SilentlyContinue | Sort-Object FullName -Descending)) {
      if (Test-Path -LiteralPath (Join-Path $dir.FullName 'libpq.dll')) { $dirs.Add($dir.FullName) }
    }
  }
  return @($dirs | Select-Object -Unique)
}

# Windows Smart App Control may block psycopg_binary wheel DLLs; fall back to signed system libpq.dll.
function Initialize-PostgresRuntime([string]$PythonPath) {
  $dbUrl = Get-ConfigValue 'ARSITA_DATABASE_URL'
  if (-not ($dbUrl -match '^postgres(ql)?://')) {
    return @{ mode = 'sqlite'; ok = $true; detail = 'SQLite lokal' }
  }
  if (Test-PythonRuns $PythonPath "import psycopg") {
    return @{ mode = 'postgres'; ok = $true; detail = 'psycopg aktif' }
  }
  foreach ($dir in (Get-LibpqDirectories)) {
    $prevPath = $env:PATH
    $prevImpl = $env:PSYCOPG_IMPL
    $env:PATH = "$dir;$prevPath"
    $env:PSYCOPG_IMPL = 'python'
    if (Test-PythonRuns $PythonPath "import psycopg") {
      return @{ mode = 'postgres'; ok = $true; detail = "psycopg pure-Python + libpq ($dir)" }
    }
    $env:PATH = $prevPath
    $env:PSYCOPG_IMPL = $prevImpl
  }
  return @{
    mode = 'postgres'
    ok = $false
    detail = 'psycopg gagal dimuat (DLL diblokir Application Control dan libpq.dll tidak ditemukan di Program Files).'
  }
}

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
  if (-not $Python -or -not $PythonExecutable) { return $null }
  $expectedPython = [System.IO.Path]::GetFullPath($PythonExecutable)
  $venvPython = [System.IO.Path]::GetFullPath($Python)
  $actualPython = [System.IO.Path]::GetFullPath($process.ExecutablePath)
  if (-not $actualPython.Equals($expectedPython, [System.StringComparison]::OrdinalIgnoreCase) -and
      -not $actualPython.Equals($venvPython, [System.StringComparison]::OrdinalIgnoreCase)) { return $null }
  $portPattern = "(?i)-m\s+waitress\b.*--listen=0\.0\.0\.0:$Port\b.*--call\s+backend\.app:create_app\b"
  if ($process.CommandLine -notmatch $portPattern) { return $null }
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
  if (-not $Python -or -not $PythonExecutable) { return @() }
  $expectedPython = [System.IO.Path]::GetFullPath($PythonExecutable)
  $venvPython = [System.IO.Path]::GetFullPath($Python)
  $pattern = "(?i)-m\s+waitress\b.*--listen=0\.0\.0\.0:$Port\b.*--call\s+backend\.app:create_app\b"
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
  @{ pid = [int]$ProcessId; project = $ProjectRoot; port = $Port } | ConvertTo-Json | Set-Content -LiteralPath $StateFile -Encoding UTF8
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
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/me" -UseBasicParsing -TimeoutSec 2
    return $response.StatusCode -eq 200
  } catch { return $false }
}

function Invoke-ArsitaSetup {
  $target = if ($Python) { $Python } else { $AnyWorkingPython }
  if (-not $target) {
    Write-Error 'Python 3 tidak ditemukan. Pasang Python 3 terlebih dahulu lalu jalankan ulang perintah setup.'
    return $false
  }
  Write-Host "Memasang dependensi dari backend\requirements.txt menggunakan: $target"
  & $target -m pip install -r $RequirementsFile
  if ($LASTEXITCODE -ne 0) {
    Write-Error 'Pemasangan dependensi gagal.'
    return $false
  }
  Write-Host 'Dependensi ARSITA berhasil dipasang.'
  return $true
}

function Test-ArsitaEnvironment {
  $ok = $true
  Write-Host '=== Pemeriksaan Lingkungan ARSITA ==='

  if ($Python) {
    $ver = (& $Python --version 2>&1 | Out-String).Trim()
    Write-Host "[OK]   Python & paket inti: $ver ($Python)"
  } elseif ($AnyWorkingPython) {
    Write-Host "[FAIL] Python ditemukan ($AnyWorkingPython), tetapi paket belum lengkap. Jalankan: .\arsita-service.ps1 setup"
    $ok = $false
  } else {
    Write-Host '[FAIL] Python 3 tidak ditemukan pada perangkat ini.'
    $ok = $false
  }

  if (Test-Path -LiteralPath $FrontendIndex) {
    Write-Host "[OK]   Bundel web frontend tersedia ($FrontendIndex)"
  } else {
    Write-Host "[FAIL] frontend\dist\index.html tidak ditemukan. Jalankan 'npm run build' di folder frontend."
    $ok = $false
  }

  if ($Python) {
    $missing = @()
    foreach ($mod in @('flask', 'waitress', 'dotenv', 'pypdf', 'PIL', 'reportlab', 'boto3')) {
      if (-not (Test-PythonRuns $Python "import $mod")) { $missing += $mod }
    }
    if ($missing.Count -eq 0) {
      Write-Host '[OK]   Seluruh modul Python (requirements.txt) tersedia.'
    } else {
      Write-Host "[FAIL] Modul belum terpasang: $($missing -join ', '). Jalankan: .\arsita-service.ps1 setup"
      $ok = $false
    }

    $pg = Initialize-PostgresRuntime $Python
    if ($pg.mode -eq 'postgres') {
      if (-not $pg.ok) {
        Write-Host "[FAIL] PostgreSQL driver: $($pg.detail)"
        $ok = $false
      } else {
        Write-Host "[OK]   PostgreSQL driver: $($pg.detail)"
        $connScript = @'
import sys, urllib.parse
from backend.config import Config
import psycopg
url = Config.DATABASE_URL
u = urllib.parse.urlparse(url)
target = f"{u.hostname}:{u.port or 5432}/{u.path.lstrip('/')}"
try:
    with psycopg.connect(url, connect_timeout=4) as conn:
        conn.execute("SELECT 1")
    print(f"OK|{target}")
except Exception as exc:
    print(f"ERR|{target}|{exc}")
    sys.exit(1)
'@
        $out = ($connScript | & $Python - 2>&1 | Out-String).Trim()
        if ($LASTEXITCODE -eq 0 -and $out -match 'OK\|(.+)') {
          Write-Host "[OK]   Koneksi PostgreSQL berhasil: $($Matches[1])"
        } else {
          $msg = if ($out -match 'ERR\|([^|]+)\|(.+)') { "$($Matches[1]) -> $($Matches[2])" } else { $out }
          Write-Host "[FAIL] Koneksi PostgreSQL gagal: $msg"
          if ($msg -match 'localhost|127\.0\.0\.1') {
            Write-Host '       Tip: ARSITA_DATABASE_URL menunjuk ke localhost. Pastikan role & database ada di PostgreSQL lokal, atau ganti ke server PostgreSQL bersama.'
          }
          $ok = $false
        }
      }
    } else {
      Write-Host '[OK]   Mode database: SQLite lokal (ARSITA_DATABASE_URL tidak diatur).'
    }
  }

  $r2Backend = Get-ConfigValue 'ARSITA_STORAGE_BACKEND'
  if (-not $r2Backend) { $r2Backend = 'auto' }
  $r2Ready = (Get-ConfigValue 'R2_ACCESS_KEY_ID') -and (Get-ConfigValue 'R2_SECRET_ACCESS_KEY') -and (Get-ConfigValue 'R2_BUCKET')
  if ($r2Ready) {
    Write-Host "[OK]   Penyimpanan berkas: Cloudflare R2 (mode=$r2Backend)"
  } elseif ($r2Backend -eq 'r2') {
    Write-Host '[FAIL] ARSITA_STORAGE_BACKEND=r2 tetapi kredensial R2 di .env belum lengkap.'
    $ok = $false
  } else {
    Write-Host "[OK]   Penyimpanan berkas: lokal (folder storage\, mode=$r2Backend)"
  }

  if (Test-ServiceReady) {
    Write-Host "[INFO] ARSITA sudah aktif dan merespons di http://127.0.0.1:$Port"
  } else {
    Write-Host "[OK]   Port $Port siap digunakan."
  }

  return $ok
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
  if (-not $Python) {
    if ($AnyWorkingPython) {
      Write-Error "Dependensi Python belum terpasang pada $AnyWorkingPython. Jalankan: .\arsita-service.ps1 setup"
    } else {
      Write-Error 'Python 3 yang dapat dijalankan tidak ditemukan. Pasang Python 3 lalu jalankan: .\arsita-service.ps1 setup'
    }
    return $false
  }
  if (-not (Test-Path -LiteralPath $FrontendIndex)) {
    Write-Error "Bundel web tidak ditemukan ($FrontendIndex). Jalankan 'npm run build' di folder frontend."
    return $false
  }

  $pg = Initialize-PostgresRuntime $Python
  if (-not $pg.ok) {
    Write-Error $pg.detail
    return $false
  }

  $state = Read-ServiceState
  $runningProcess = if ($state) { Get-ServiceProcess $state.pid } else { $null }
  if (-not $runningProcess) { $runningProcess = Find-ServiceProcess }
  if ($runningProcess) {
    if (Test-ServiceReady) {
      Save-ServiceState $runningProcess.ProcessId
      Write-Host 'ARSITA sudah berjalan.'
      Write-Host "Alamat di komputer host: http://127.0.0.1:$Port"
      foreach ($ip in (Get-LanAddresses)) { Write-Host "Alamat untuk perangkat di jaringan kantor: http://${ip}:$Port" }
      return $true
    }
    Write-Error "Proses ARSITA dengan PID $($runningProcess.ProcessId) masih berjalan tetapi web belum merespons. Jalankan aksi stop, lalu start kembali."
    return $false
  }
  if ($state) { Remove-Item -LiteralPath $StateFile -Force -ErrorAction SilentlyContinue }

  New-Item -ItemType Directory -Path $ServiceDir, $LogDir -Force | Out-Null
  $process = Start-Process -FilePath $Python `
    -ArgumentList "-m waitress --listen=0.0.0.0:$Port --call backend.app:create_app" `
    -WorkingDirectory $ProjectRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $StdoutLog -RedirectStandardError $StderrLog
  Save-ServiceState $process.Id

  for ($i = 0; $i -lt 40; $i++) {
    $runningProcess = Find-ServiceProcess
    if ($runningProcess -and (Test-ServiceReady)) {
      Save-ServiceState $runningProcess.ProcessId
      Write-Host 'ARSITA berjalan di latar belakang.'
      Write-Host "Alamat di komputer host: http://127.0.0.1:$Port"
      foreach ($ip in (Get-LanAddresses)) { Write-Host "Alamat untuk perangkat di jaringan kantor: http://${ip}:$Port" }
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

  $displayName = "ARSITA web (LAN, TCP $Port)"
  if (Get-NetFirewallRule -DisplayName $displayName -ErrorAction SilentlyContinue) {
    Remove-NetFirewallRule -DisplayName $displayName
  }
  New-NetFirewallRule -DisplayName $displayName -Direction Inbound -Action Allow `
    -Protocol TCP -LocalPort $Port -RemoteAddress LocalSubnet -Profile Public | Out-Null
  Write-Host "Firewall mengizinkan ARSITA dari subnet lokal pada profil Public (TCP $Port)."
  return $true
}

switch ($Action) {
  'setup' {
    if (-not (Invoke-ArsitaSetup)) { exit 1 }
  }
  'check' {
    if (-not (Test-ArsitaEnvironment)) { exit 1 }
  }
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
