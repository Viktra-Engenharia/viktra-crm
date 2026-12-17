"""Import a settings module in a clean process, as a server or a test run would."""
import json
import os
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
LOCAL_URL = "postgres://postgres@127.0.0.1:5432/viktra_crm"


def run(args, **env):
    # An empty value still counts as "set", so a local .env cannot fill it back in.
    base = {
        "DJANGO_SETTINGS_MODULE": "config.settings",
        "DATABASE_URL": LOCAL_URL,
        "CRM_SECRET_KEY": "k" * 10 + "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJ",
        "CRM_DEBUG": "",
        "CRM_ALLOWED_HOSTS": "",
        "CRM_CSRF_TRUSTED_ORIGINS": "",
        "RENDER_EXTERNAL_HOSTNAME": "",
    }
    return subprocess.run(
        [sys.executable, *args], cwd=ROOT, capture_output=True, text=True,
        env={**os.environ, **base, **env},
    )


def read_setting(expression, module="config.settings", **env):
    code = f"import json, {module} as s; print(json.dumps({expression}))"
    result = run(["-c", code], **env)
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)
