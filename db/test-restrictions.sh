#!/bin/sh
# Full local run: base schema + security + owner + accounts + restrictions, then checks.
set -e
cd "$(dirname "$0")/.."
P="psql -h /tmp/pgt -p 55432 -U postgres -d uhub_t -At -q -v ON_ERROR_STOP=1"
"$(dirname "$0")/apply-test.sh" >/dev/null 2>&1
$P -f $(dirname "$0")/profile-access.sql >/dev/null
$P -f $(dirname "$0")/platform-owner.sql >/dev/null
$P -f $(dirname "$0")/accounts.sql >/dev/null 2>&1
export DATABASE_URL="postgres://postgres@/uhub_t?host=/tmp/pgt&port=55432" IMPORT_DEFAULT_PASSWORD="${IMPORT_DEFAULT_PASSWORD:-test-only-password}"
node tools/load.js >/dev/null
$P -c "insert into persons(uid,full_name) values (next_uid('staff',2024,'01','022','12'),'مسؤول الجامعة'),(next_uid('staff',2024,'01','022','12'),'ضابط السلامة')" >/dev/null
$P -c "do \$\$ declare r record; a uuid; begin for r in select id from persons where auth_user_id is null loop a := gen_random_uuid(); insert into auth.users(id) values (a); update persons set auth_user_id=a where id=r.id; end loop; end \$\$;" >/dev/null
$P -c "insert into role_assignments(person_id,role,scope_type,scope_code) select id,'university_admin','university','022' from persons where full_name='مسؤول الجامعة'" >/dev/null
$P -f $(dirname "$0")/restrictions.sql >/dev/null
echo "BUILD_OK"
