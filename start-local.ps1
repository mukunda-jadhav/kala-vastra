$ErrorActionPreference = 'Stop'
$apiDir = $PSScriptRoot
$runtimeDir = [IO.Path]::GetFullPath((Join-Path $apiDir '../../work'))
$pgBin = Join-Path $runtimeDir 'postgresql/pgsql/bin'
$pgData = Join-Path $runtimeDir 'pgdata'
& (Join-Path $pgBin 'pg_ctl.exe') -D $pgData status *> $null
if ($LASTEXITCODE -ne 0) {
  & (Join-Path $pgBin 'pg_ctl.exe') -D $pgData -l (Join-Path $runtimeDir 'postgres.log') -o '-h 127.0.0.1 -p 54329' -w start
  if ($LASTEXITCODE -ne 0) { throw 'PostgreSQL failed to start' }
}
if (-not (Get-NetTCPConnection -LocalPort 4000 -State Listen -ErrorAction SilentlyContinue)) {
  Start-Process -FilePath (Get-Command node).Source -ArgumentList 'dist/server.js' -WorkingDirectory $apiDir -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeDir 'api.log') -RedirectStandardError (Join-Path $runtimeDir 'api-error.log')
}
$appReady = $false
for ($attempt = 0; $attempt -lt 30; $attempt++) {
  try {
    $healthResult = Invoke-RestMethod -Uri 'http://127.0.0.1:4000/health' -TimeoutSec 2
    if ($healthResult.status -eq 'ok') { $appReady = $true; break }
  } catch { }
  Start-Sleep -Milliseconds 500
}
if (-not $appReady) { throw 'The app did not become ready. Check work/api-error.log.' }
Write-Output 'Storefront: http://localhost:4000 | Admin: http://localhost:4000/admin'
