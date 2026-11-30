#!/usr/bin/env bash
# Restore drill (docs/sis/11 §11.3): restores a backup into an EMPTY database that is not production (a separate Supabase
# project made for the drill, or a local PostgreSQL), then runs the integrity checks and compares the row counts with the
# ones recorded at backup time.   TARGET_DB_URL='postgresql://…' ./ops/restore-drill.sh backups/production-….dump
set -euo pipefail
dump="${1:?usage: TARGET_DB_URL=... ops/restore-drill.sh <file.dump>}"
: "${TARGET_DB_URL:?set TARGET_DB_URL in the environment}"
case "$TARGET_DB_URL" in *pgjfjxscjfzmpqwtshkj*) echo "refusing: the target is the production project"; exit 1;; esac
sha256sum -c "$dump.sha256"
start=$(date +%s)
pg_restore --no-owner --no-privileges --exit-on-error --dbname="$TARGET_DB_URL" "$dump"
took=$(( $(date +%s) - start ))
psql "$TARGET_DB_URL" -X -q -A -F ' | ' -c 'select * from sis_integrity_check()' > "$dump.restored.txt"
echo "restored in ${took}s; integrity after restore:"; cat "$dump.restored.txt"
if grep -q ' | f | ' "$dump.restored.txt"; then echo "RESULT: FAILED (a check is false)"; exit 1; fi
if [ -f "$dump.checks.txt" ] && ! diff <(grep 'row counts' "$dump.checks.txt") <(grep 'row counts' "$dump.restored.txt"); then
  echo "RESULT: FAILED (row counts differ from the backup)"; exit 1; fi
echo "RESULT: PASSED — record the date, the file, ${took}s and this output in docs/sis/restore-log.md"
