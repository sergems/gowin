# Pull the current production database + slide images from the Linode server into local dev.
# Prompts for the SSH password; nothing is stored on disk.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$secure = Read-Host 'SSH password for root@172.105.149.205' -AsSecureString
$env:SSH_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringAuto(
    [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))

Write-Host 'Creating a fresh dump and staging slide images on the server...' -ForegroundColor Cyan
$env:SSH_COMMAND = 'cd /var/www/gowin && docker compose exec -T db pg_dump -U gowin -Fc -d gowindb > /var/www/gowin/prod-gowindb.dump && rm -rf /var/www/gowin/prod-slides && mkdir -p /var/www/gowin/prod-slides && docker compose cp app:/app/uploads/slides/. /var/www/gowin/prod-slides/ && ls -lh /var/www/gowin/prod-gowindb.dump'
python tools\ssh_run.py

Write-Host 'Downloading dump and images...' -ForegroundColor Cyan
python tools\prod_download.py

Write-Host 'Removing temporary files from the server...' -ForegroundColor Cyan
$env:SSH_COMMAND = 'rm -rf /var/www/gowin/prod-gowindb.dump /var/www/gowin/prod-slides'
python tools\ssh_run.py

Write-Host 'Restoring local gowindb...' -ForegroundColor Cyan
.\db.ps1 restore

Write-Host 'Done. Restart the API if it is running (Stop-Process on node, then .\dev-api.ps1).' -ForegroundColor Green
