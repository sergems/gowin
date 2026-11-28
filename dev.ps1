# Start both GoWin dev servers in separate windows.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
$ps = (Get-Command pwsh -ErrorAction SilentlyContinue).Source
if (-not $ps) { $ps = (Get-Command powershell).Source }

$apiScript = "`"$root\dev-api.ps1`""
$webScript = "`"$root\dev-web.ps1`""
Start-Process -FilePath $ps -ArgumentList '-NoExit', '-File', $apiScript -WorkingDirectory $root
Start-Process -FilePath $ps -ArgumentList '-NoExit', '-File', $webScript -WorkingDirectory $root
Write-Host 'API: http://localhost:8080  |  Web: http://localhost:5000' -ForegroundColor Green
