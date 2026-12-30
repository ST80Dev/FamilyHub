#!/usr/bin/env bash
# Applica tutte le migration a un database temporaneo e lancia i test RLS.
# Richiede un Postgres 15+ locale; la connessione si configura con le variabili
# standard PGHOST / PGPORT / PGUSER. Non tocca mai il progetto Supabase remoto.
set -euo pipefail
cd "$(dirname "$0")/.."
db="familyhub_test_$$"
createdb "$db"
trap 'dropdb "$db"' EXIT
q=(psql -d "$db" -v ON_ERROR_STOP=1 -q)
for f in tests/00_supabase_stub.sql migrations/*.sql; do "${q[@]}" -f "$f"; done
"${q[@]}" -o /dev/null -f tests/rls_test.sql
echo "Tutti i test sono passati"
