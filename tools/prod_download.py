"""Download the production DB dump and slide images over SFTP. Credentials from env vars."""
import os
import stat
from pathlib import Path

import paramiko

host = os.environ.get("SSH_HOST", "172.105.149.205")
user = os.environ.get("SSH_USER", "root")
password = os.environ.get("SSH_PASSWORD")
if not password:
    raise SystemExit("SSH_PASSWORD is not set")

root = Path(__file__).resolve().parent.parent
dump_local = root / "backups" / "prod-gowindb.dump"
slides_local = root / "artifacts" / "api-server" / "uploads" / "slides"
dump_local.parent.mkdir(parents=True, exist_ok=True)
slides_local.mkdir(parents=True, exist_ok=True)

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username=user, password=password, timeout=30, look_for_keys=False, allow_agent=False)
sftp = client.open_sftp()

print(f"Downloading dump -> {dump_local}")
sftp.get("/var/www/gowin/prod-gowindb.dump", str(dump_local))
print(f"  {dump_local.stat().st_size / 1024 / 1024:.1f} MB")

remote_dir = "/var/www/gowin/prod-slides"
count = 0
for name in sftp.listdir(remote_dir):
    remote = f"{remote_dir}/{name}"
    if stat.S_ISREG(sftp.stat(remote).st_mode):
        sftp.get(remote, str(slides_local / name))
        count += 1
print(f"Downloaded {count} slide images -> {slides_local}")

sftp.close()
client.close()
