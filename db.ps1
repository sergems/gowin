# Local PostgreSQL helper: .\db.ps1 start|stop|status|restore|shell
# restore uses backups/prod-gowindb.dump when present, else a clean schema + migrations.
# Server binaries: C:\Users\serge\pg17  |  psql client: WSL Ubuntu (~/pgclient)
param(
    [Parameter(Mandatory = $true)]
    [ValidateSet('start', 'stop', 'status', 'restore', 'shell')]
    [string]$Action
)

$ErrorActionPreference = 'Stop'
$pgHome = if ($env:PG_HOME) { $env:PG_HOME } else { 'C:\Users\serge\pg17' }
$bin = Join-Path $pgHome 'bin'
$data = Join-Path $pgHome 'data'
$log = Join-Path $pgHome 'pg.log'
$ctl = Join-Path $bin 'pg_ctl.exe'

function Invoke-PgCtl([string[]]$Arguments, [switch]$Detached) {
    $out = Join-Path $pgHome 'ctl.out'
    $err = Join-Path $pgHome 'ctl.err'
    $proc = Start-Process -FilePath $ctl -ArgumentList $Arguments -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
    if (-not $Detached) { $proc.WaitForExit() }
    Start-Sleep -Milliseconds 500
    Get-Content $out -ErrorAction SilentlyContinue
    if ((Test-Path $err) -and (Get-Item $err).Length -gt 0) { Get-Content $err }
}

# Run a bash script in WSL (base64 keeps paths with spaces intact).
function Invoke-WslPsql([string]$Script) {
    $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Script))
    wsl -e bash -c "echo $encoded | base64 -d | bash"
}

$psqlPrefix = 'cd ~/pgclient; LD_LIBRARY_PATH=$HOME/pgclient/root/usr/lib/x86_64-linux-gnu root/usr/lib/postgresql/18/bin/psql -h 172.31.208.1 -p 5432 -U postgres'

switch ($Action) {
    'start' {
        # listen_addresses and pg_hba are configured in $data for both Windows and WSL access.
        Invoke-PgCtl @('-D', $data, '-l', $log, 'start') -Detached
    }
    'stop' { Invoke-PgCtl @('-D', $data, 'stop', '-m', 'fast') }
    'status' { Invoke-PgCtl @('-D', $data, 'status') }
    'restore' {
        $drive = $PSScriptRoot.Substring(0, 1).ToLower()
        $rest = $PSScriptRoot.Substring(2).Replace('\', '/')
        $prodDump = Join-Path $PSScriptRoot 'backups\prod-gowindb.dump'
        Write-Host 'Recreating gowindb (this wipes local data)...' -ForegroundColor Yellow
        Invoke-WslPsql "$psqlPrefix -d postgres -c 'DROP DATABASE IF EXISTS gowindb;' -c 'CREATE DATABASE gowindb;'"
        if (Test-Path $prodDump) {
            $dump = "/mnt/$drive$rest/backups/prod-gowindb.dump"
            $restoreCmd = "root/usr/lib/postgresql/18/bin/pg_restore --no-owner --no-privileges --role=postgres -h 172.31.208.1 -p 5432 -U postgres -d gowindb '$dump'"
            Invoke-WslPsql "cd ~/pgclient; export LD_LIBRARY_PATH=`$HOME/pgclient/root/usr/lib/x86_64-linux-gnu; $restoreCmd"
            Write-Host 'Applying performance indexes and Kelpay migration...' -ForegroundColor Yellow
            Invoke-WslPsql "$psqlPrefix -d gowindb -f '/mnt/$drive$rest/migrations/v5-performance.sql'"
            Invoke-WslPsql "$psqlPrefix -d gowindb -f '/mnt/$drive$rest/migrations/v6-kelpay.sql'"
            Invoke-WslPsql "$psqlPrefix -d gowindb -f '/mnt/$drive$rest/migrations/v7-kelpay-indexes.sql'"
            Invoke-WslPsql "$psqlPrefix -d gowindb -f '/mnt/$drive$rest/migrations/v8-deposit-failed-transaction.sql'"
            Invoke-WslPsql "$psqlPrefix -d gowindb -f '/mnt/$drive$rest/migrations/v9-audit-logs.sql'"
            Invoke-WslPsql "$psqlPrefix -d gowindb -f '/mnt/$drive$rest/migrations/v10-responsible-gambling.sql'"
            Invoke-WslPsql "$psqlPrefix -d gowindb -f '/mnt/$drive$rest/migrations/v11-dual-wallets.sql'"
        } else {
            Write-Host 'No dump found — applying clean schema and migrations (empty database)...' -ForegroundColor Yellow
            foreach ($f in @('scripts/schema.sql', 'migrations/v4.sql', 'migrations/v5-performance.sql', 'migrations/v6-kelpay.sql', 'migrations/v7-kelpay-indexes.sql', 'migrations/v8-deposit-failed-transaction.sql', 'migrations/v9-audit-logs.sql', 'migrations/v10-responsible-gambling.sql', 'migrations/v11-dual-wallets.sql')) {
                Invoke-WslPsql "$psqlPrefix -d gowindb -f '/mnt/$drive$rest/$f'"
            }
        }
    }
    'shell' {
        Invoke-WslPsql "$psqlPrefix -d gowindb"
    }
}
