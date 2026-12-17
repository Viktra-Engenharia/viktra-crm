#!/usr/bin/env bash
# Daily backup: pg_dump -> age -> rclone. Keeps 30 daily and 12 monthly copies.
# Needs BACKUP_DATABASE_URL, AGE_RECIPIENT (public key) and RCLONE_REMOTE (destination folder).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

require BACKUP_DATABASE_URL AGE_RECIPIENT RCLONE_REMOTE
RCLONE="${RCLONE:-rclone}"
KEEP_DAILY=30
KEEP_MONTHLY=12

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
stamp=$(date -u +%Y-%m-%dT%H%M%SZ)
name="viktra-$stamp.dump.age"
monthly="viktra-${stamp:0:7}.dump.age"

# Only the public schema: that is where Django lives; the others belong to Supabase.
# The plain dump goes straight into age and never touches the disk.
pg "$PG_DUMP" --format=custom --schema=public --no-owner --no-privileges --dbname="$BACKUP_DATABASE_URL" |
  "$AGE" -r "$AGE_RECIPIENT" > "$work/$name"

"$RCLONE" copyto "$work/$name" "$RCLONE_REMOTE/daily/$name"

# Reached only after a successful upload (set -e): the CRM banner reads this row.
sql "$BACKUP_DATABASE_URL" -v detail="$name" <<'SQL'
INSERT INTO core_backuprun (finished_at, ok, db_bytes, detail)
VALUES (now(), true, pg_database_size(current_database()), :'detail');
SQL
echo "Backup enviado: daily/$name"

# The first successful backup of each month is also the monthly copy.
files=$("$RCLONE" lsf -R --files-only "$RCLONE_REMOTE")
if ! grep -qxF "monthly/$monthly" <<< "$files"; then
  "$RCLONE" copyto "$work/$name" "$RCLONE_REMOTE/monthly/$monthly"
  echo "Cópia mensal criada: monthly/$monthly"
fi

# prune <folder> <how many to keep>: the names sort by date.
prune() {
  local folder=$1 keep=$2 listing old
  listing=$("$RCLONE" lsf --files-only "$RCLONE_REMOTE/$folder")
  { grep '^viktra-.*\.dump\.age$' <<< "$listing" || true; } | sort -r | tail -n +$((keep + 1)) |
    while IFS= read -r old; do
      "$RCLONE" deletefile "$RCLONE_REMOTE/$folder/$old" < /dev/null
    done
}
prune daily "$KEEP_DAILY"
prune monthly "$KEEP_MONTHLY"

echo "Linhas por tabela (para conferir numa restauração):"
row_counts "$BACKUP_DATABASE_URL"
