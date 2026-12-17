#!/usr/bin/env bash
# Restores one backup file into an EMPTY database.
# Usage: restore.sh <file.dump.age>, with RESTORE_DATABASE_URL and AGE_KEY_FILE (private key file).
set -euo pipefail
source "$(dirname "${BASH_SOURCE[0]}")/lib.sh"

[[ $# -eq 1 ]] || die "uso: restore.sh <arquivo.dump.age>"
file=$1
require RESTORE_DATABASE_URL AGE_KEY_FILE
[[ -f "$file" ]] || die "arquivo não encontrado: $file"

# Decrypt once to nowhere: a wrong key or a damaged file stops here, before the database.
"$AGE" -d -i "$AGE_KEY_FILE" < "$file" > /dev/null ||
  die "chave errada ou arquivo corrompido; o banco não foi tocado"

objects=$(sql "$RESTORE_DATABASE_URL" <<'SQL'
SELECT count(*) FROM pg_class WHERE relnamespace = 'public'::regnamespace;
SQL
)
[[ "$objects" == "0" ]] || die "o banco de destino não está vazio; nada foi alterado"

# --schema=public skips "CREATE SCHEMA public", which every database already has.
# One transaction: if anything fails, the target stays empty.
"$AGE" -d -i "$AGE_KEY_FILE" < "$file" |
  pg "$PG_RESTORE" --schema=public --single-transaction --exit-on-error --no-owner --no-privileges \
    --dbname="$RESTORE_DATABASE_URL"

echo "Restauração concluída. Linhas por tabela:"
row_counts "$RESTORE_DATABASE_URL"
