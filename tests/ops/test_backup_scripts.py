"""Runs scripts/backup/*.sh for real against the test database, uploading to a local folder.

Skipped when bash, age or a PostgreSQL client is missing; BACKUP_TESTS_REQUIRED=1 (the backup-tests
workflow) turns the skip into a failure. The client is either installed (PG_DUMP, PG_RESTORE, PSQL)
or the one inside the local database container (BACKUP_TEST_PG_CONTAINER).
"""
import os
import re
import shutil
import subprocess
import uuid
from datetime import date, timedelta
from pathlib import Path

import pytest
from django.db import connection

from apps.core.models import BackupRun

# The scripts run in other processes, so they only see committed rows.
pytestmark = pytest.mark.django_db(transaction=True)

ROOT = Path(__file__).resolve().parents[2]
SCRIPTS = ROOT / "scripts" / "backup"
EXE = ".exe" if os.name == "nt" else ""
MARKER = "Marcador Que Nao Pode Vazar"

# Stands in for rclone with a local folder as the remote; only the commands backup.sh uses.
FAKE_RCLONE = """#!/usr/bin/env bash
set -euo pipefail
[[ -z "${FAKE_RCLONE_FAIL:-}" ]] || exit 1
command=$1
shift
case $command in
  copyto) mkdir -p "$(dirname "$2")" && cp "$1" "$2" ;;
  deletefile) rm "$1" ;;
  lsf)
    depth=(-maxdepth 1)
    while [[ $1 == -* ]]; do [[ $1 != -R ]] || depth=(); shift; done
    cd "$1" && find . "${depth[@]}" -type f | sed 's|^\\./||' ;;
  *) exit 2 ;;
esac
"""


def unavailable(reason):
    if os.environ.get("BACKUP_TESTS_REQUIRED"):
        pytest.fail(reason)
    pytest.skip(reason)


def find_bash():
    if os.environ.get("BASH_BIN"):
        return os.environ["BASH_BIN"]
    if os.name != "nt":
        return shutil.which("bash")
    # On Windows the bash on PATH may be WSL's; use the one that comes with Git.
    git = shutil.which("git")
    for folder in Path(git).parents if git else []:
        if (folder / "usr" / "bin" / "bash.exe").is_file():
            return str(folder / "usr" / "bin" / "bash.exe")
    return None


def find_age():
    found = os.environ.get("AGE") or shutil.which("age")
    if found:
        return Path(found)
    # Local copy kept out of git, in this checkout or in the one that holds this worktree.
    for folder in [ROOT, *ROOT.parents]:
        candidate = folder / ".tools" / "age" / "age" / f"age{EXE}"
        if candidate.is_file():
            return candidate
    return None


def output_of(*command):
    try:
        result = subprocess.run(command, capture_output=True, text=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired):
        return None
    return result.stdout if result.returncode == 0 else None


def find_pg_client(db):
    """Environment for the scripts plus the address of the server as the client sees it."""
    tools = {name: os.environ.get(name) or shutil.which(name.lower()) for name in ("PG_DUMP", "PG_RESTORE", "PSQL")}
    server = connection.pg_version // 10000
    if all(tools.values()):
        version = re.search(r"\) (\d+)", output_of(tools["PG_DUMP"], "--version") or "")
        if version and int(version[1]) >= server:
            password = f":{db['PASSWORD']}" if db["PASSWORD"] else ""
            return tools, f"{db['USER']}{password}@{db['HOST']}:{db['PORT'] or 5432}"
    container = os.environ.get("BACKUP_TEST_PG_CONTAINER", "viktra-crm-db")
    published = output_of("docker", "port", container, "5432") if shutil.which("docker") else None
    if published and any(line.endswith(f":{db['PORT']}") for line in published.split()):
        env = {"PG_CONTAINER": container, "PG_DUMP": "pg_dump", "PG_RESTORE": "pg_restore", "PSQL": "psql"}
        return env, f"{db['USER']}@127.0.0.1:5432"
    return None


class Backup:
    def __init__(self, folder, bash, age, env, address):
        self.folder, self.bash, self.age, self.address = folder, bash, age, address
        self.keygen = os.environ.get("AGE_KEYGEN") or str(age.with_name(f"age-keygen{age.suffix}"))
        self.remote = folder / "remote"
        self.remote.mkdir()
        self.fake_rclone = folder / "fake-rclone"
        self.fake_rclone.write_text(FAKE_RCLONE, newline="\n")
        self.fake_rclone.chmod(0o755)
        self.key, self.recipient = self.new_key("key.txt")
        self.databases = []
        self.env = {
            **os.environ,
            **env,
            "PATH": os.pathsep.join([str(Path(bash).parent), os.environ["PATH"]]),
            "AGE": age.as_posix(),
            "RCLONE": os.environ.get("RCLONE") or self.fake_rclone.as_posix(),
            "RCLONE_REMOTE": self.remote.as_posix(),
            "AGE_RECIPIENT": self.recipient,
            "BACKUP_DATABASE_URL": self.url(connection.settings_dict["NAME"]),
        }

    def url(self, database):
        return f"postgres://{self.address}/{database}"

    def new_key(self, name):
        path = self.folder / name
        subprocess.run([self.keygen, "-o", str(path)], check=True, capture_output=True)
        return path, re.search(r"age1[0-9a-z]+", path.read_text())[0]

    def run(self, script, *args, **env):
        return subprocess.run(
            [self.bash, (SCRIPTS / script).as_posix(), *args],
            env={**self.env, **env}, capture_output=True, encoding="utf-8", errors="replace", timeout=300,
        )

    def backup(self, **env):
        return self.run("backup.sh", **env)

    def restore(self, archive, database, key=None):
        return self.run(
            "restore.sh", archive.as_posix(),
            RESTORE_DATABASE_URL=self.url(database), AGE_KEY_FILE=(key or self.key).as_posix(),
        )

    def archives(self, folder="daily"):
        return sorted((self.remote / folder).glob("*"))

    def empty_database(self):
        name = f"restore_{uuid.uuid4().hex[:12]}"
        with connection.cursor() as cursor:
            cursor.execute(f'CREATE DATABASE "{name}"')
        self.databases.append(name)
        return name

    def query(self, database, statement):
        client = connection.copy()
        client.settings_dict = {**client.settings_dict, "NAME": database}
        try:
            with client.cursor() as cursor:
                cursor.execute(statement)
                return cursor.fetchall() if cursor.description else None
        finally:
            client.close()

    def tables(self, database):
        rows = self.query(database, "SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
        return sorted(row[0] for row in rows)

    def row_counts(self, database):
        return {
            table: self.query(database, f'SELECT count(*) FROM public."{table}"')[0][0]
            for table in self.tables(database)
        }

    def drop_databases(self):
        with connection.cursor() as cursor:
            for name in self.databases:
                cursor.execute(f'DROP DATABASE IF EXISTS "{name}" WITH (FORCE)')


@pytest.fixture
def backup(tmp_path):
    bash, age = find_bash(), find_age()
    if not bash:
        unavailable("bash not found (set BASH_BIN)")
    if not age:
        unavailable("age not found (set AGE)")
    connection.ensure_connection()
    client = find_pg_client(connection.settings_dict)
    if not client:
        unavailable("no PostgreSQL client of the server's version, installed or in the database container")
    harness = Backup(tmp_path, bash, age, *client)
    yield harness
    harness.drop_databases()


def make_backup(backup):
    result = backup.backup()
    assert result.returncode == 0, result.stderr
    (archive,) = backup.archives()
    return archive


def test_roundtrip_same_row_counts(backup, make_member):
    for number in range(3):
        make_member(f"pessoa{number}")
    source = connection.settings_dict["NAME"]
    before = backup.row_counts(source)

    archive = make_backup(backup)
    target = backup.empty_database()
    result = backup.restore(archive, target)

    assert result.returncode == 0, result.stderr
    assert before["core_teammember"] == 3
    assert backup.row_counts(target) == before
    assert "core_teammember|3" in result.stdout.split()
    run = BackupRun.objects.get()
    assert run.ok and run.db_bytes > 0 and run.detail == archive.name
    assert [path.name for path in backup.archives("monthly")] == [f"viktra-{archive.name[7:14]}.dump.age"]


def test_archive_is_encrypted(backup, make_member):
    make_member("marcador", name=MARKER)

    content = make_backup(backup).read_bytes()

    assert content.startswith(b"age-encryption.org/v1")
    assert b"PGDMP" not in content and MARKER.encode() not in content
    plain = subprocess.run(
        [str(backup.age), "-d", "-i", str(backup.key)], input=content, capture_output=True, check=True
    )
    assert plain.stdout.startswith(b"PGDMP")


def test_wrong_key_leaves_target_untouched(backup):
    archive = make_backup(backup)
    other_key, _ = backup.new_key("other.txt")
    target = backup.empty_database()

    result = backup.restore(archive, target, key=other_key)

    assert result.returncode != 0
    assert "chave errada" in result.stderr
    assert backup.tables(target) == []


def test_restore_refuses_non_empty_database(backup):
    archive = make_backup(backup)
    target = backup.empty_database()
    backup.query(target, "CREATE TABLE keep_me (value int)")
    backup.query(target, "INSERT INTO keep_me VALUES (7)")

    result = backup.restore(archive, target)

    assert result.returncode != 0
    assert "não está vazio" in result.stderr
    assert backup.tables(target) == ["keep_me"]
    assert backup.query(target, "SELECT value FROM keep_me") == [(7,)]


def test_keeps_30_daily_12_monthly(backup):
    daily = [f"viktra-{date(2020, 1, 1) + timedelta(days=n)}T060000Z.dump.age" for n in range(40)]
    monthly = [f"viktra-{2020 + n // 12}-{n % 12 + 1:02}.dump.age" for n in range(15)]
    for folder, names in (("daily", daily), ("monthly", monthly)):
        (backup.remote / folder).mkdir()
        for name in names:
            (backup.remote / folder / name).write_bytes(b"old")

    result = backup.backup()

    assert result.returncode == 0, result.stderr
    kept_daily = [path.name for path in backup.archives("daily")]
    kept_monthly = [path.name for path in backup.archives("monthly")]
    assert len(kept_daily) == 30 and kept_daily[:-1] == daily[-29:]
    assert len(kept_monthly) == 12 and kept_monthly[:-1] == monthly[-11:]
    assert kept_daily[-1] > daily[-1] and kept_monthly[-1] > monthly[-1]


@pytest.mark.parametrize("broken", [
    {"PG_DUMP": "false"},
    {"AGE_RECIPIENT": "not-a-key"},
    {"FAKE_RCLONE_FAIL": "1"},
], ids=["dump", "encryption", "upload"])
def test_failure_writes_no_ok_row(backup, broken):
    if "FAKE_RCLONE_FAIL" in broken:
        broken = {**broken, "RCLONE": backup.fake_rclone.as_posix()}

    result = backup.backup(**broken)

    assert result.returncode != 0
    assert not BackupRun.objects.exists()
    assert backup.archives() == []
