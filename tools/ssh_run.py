"""Run a command on the production server over SSH. Credentials come from env vars."""
import os
import sys

import paramiko

host = os.environ.get("SSH_HOST", "172.105.149.205")
user = os.environ.get("SSH_USER", "root")
password = os.environ.get("SSH_PASSWORD")
command = os.environ.get("SSH_COMMAND") or (sys.argv[1] if len(sys.argv) > 1 else None)
if not command:
    raise SystemExit("No command given (set SSH_COMMAND env var)")

if not password:
    raise SystemExit("SSH_PASSWORD is not set")

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(host, username=user, password=password, timeout=30, look_for_keys=False, allow_agent=False)
stdin, stdout, stderr = client.exec_command(command, timeout=int(os.environ.get('SSH_TIMEOUT', '300')))
out = stdout.read().decode("utf-8", "replace")
err = stderr.read().decode("utf-8", "replace")
status = stdout.channel.recv_exit_status()
sys.stdout.reconfigure(encoding='utf-8', errors='replace')
sys.stderr.reconfigure(encoding='utf-8', errors='replace')
sys.stdout.write(out)
if err:
    sys.stderr.write(err)
client.close()
raise SystemExit(status)
