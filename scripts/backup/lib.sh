# Shared by backup.sh and restore.sh.
# Tool paths can be replaced by environment variables; PG_CONTAINER runs the PostgreSQL
# tools inside a Docker container (for a computer that has no PostgreSQL client installed).
PG_DUMP="${PG_DUMP:-pg_dump}"
PG_RESTORE="${PG_RESTORE:-pg_restore}"
PSQL="${PSQL:-psql}"
AGE="${AGE:-age}"

die() { echo "ERRO: $*" >&2; exit 1; }

require() {
  local name
  for name in "$@"; do
    [[ -n "${!name:-}" ]] || die "defina a variável $name"
  done
}

pg() {
  if [[ -n "${PG_CONTAINER:-}" ]]; then
    docker exec -i "$PG_CONTAINER" "$@"
  else
    "$@"
  fi
}

# sql <database url> [psql options]; the statement comes from stdin.
sql() {
  local url=$1
  shift
  pg "$PSQL" --dbname="$url" -X -q -t -A -v ON_ERROR_STOP=1 "$@" | tr -d '\r'
}

# "table|rows" for every table, to compare a restore with the backup log.
row_counts() {
  sql "$1" <<'SQL'
SELECT table_name,
       (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM public.%I', table_name),
                                            false, true, '')))[1]::text
FROM information_schema.tables
WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
ORDER BY table_name;
SQL
}
