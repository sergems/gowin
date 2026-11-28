# Start the GoWin Vite dev server on port 5000 (proxies /api and /ws to :8080).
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

$env:PORT = '5000'
pnpm --filter @workspace/gowin run dev
