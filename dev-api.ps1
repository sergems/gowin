# Start the GoWin API server on port 8080 with local .env values loaded.
$ErrorActionPreference = 'Stop'
$root = $PSScriptRoot
Set-Location $root

if (Test-Path "$root\.env") {
    foreach ($line in Get-Content "$root\.env") {
        if ($line -match '^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$') {
            $value = $matches[2]
            if ($value -match '^"(.*)"$') { $value = $matches[1] }
            [Environment]::SetEnvironmentVariable($matches[1], $value, 'Process')
        }
    }
}

$env:PORT = '8080'
if (-not (Test-Path "$root\artifacts\api-server\dist\index.mjs")) {
    Write-Host 'Building API server...' -ForegroundColor Yellow
    pnpm --filter @workspace/api-server run build
}
pnpm --filter @workspace/api-server run start
