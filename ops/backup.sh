#!/usr/bin/env bash
# Logical backup of one database (docs/sis/11 §11.2, layer 3 and 4). The connection string is read from the environment and is
# never written to the repository:  SOURCE_DB_URL='postgresql://…' ./ops/backup.sh production
# Produces backups/<label>-<UTC time>.dump (pg_dump custom format: schema, data, functions, triggers and policies) and a
# .sha256 next to it. Encrypt the file before it leaves this machine (for example: age -r <key> file.dump > file.dump.age).
set -euo pipefail
label="${1:?usage: SOURCE_DB_URL=... ops/backup.sh <label>}"
: "${SOURCE_DB_URL:?set SOURCE_DB_URL in the environment (never in a file in the repository)}"
mkdir -p backups
out="backups/${label}-$(date -u +%Y%m%dT%H%M%SZ).dump"
pg_dump --format=custom --no-owner --no-privileges --schema=public --dbname="$SOURCE_DB_URL" --file="$out"
sha256sum "$out" > "$out.sha256"
echo "backup written: $out ($(du -h "$out" | cut -f1))"
psql "$SOURCE_DB_URL" -X -q -A -F ' | ' -c 'select * from sis_integrity_check()' > "$out.checks.txt"
echo "integrity of the source at backup time:"; cat "$out.checks.txt"
