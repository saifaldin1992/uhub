#!/bin/sh
P="psql -h /tmp/pgt -p 55432 -U postgres -d uhub_t -At -q"
ID(){ $P -c "select auth_user_id from persons where $1"; }
PID(){ $P -c "select id from persons where $1"; }
S1=$(ID "uid='2026010222200011'"); TU=$(ID "full_name='د. سامر الخروف'"); ADM=$(ID "full_name='مسؤول الجامعة'")
S1P=$(PID "uid='2026010222200011'"); TUP=$(PID "full_name='د. سامر الخروف'")
R(){ $P -c "set role authenticated; do \$\$ begin perform set_config('test.uid','$1',false); end \$\$; $2" 2>&1 | grep -v '^DO$' | tr '\n' ' '; echo; }
UPD="with u as (update grades set score=score where semester='2026-1' returning 1) select 'rows: '||count(*) from u"
echo "== limited: student loses grade view"
R "$ADM" "select set_person_restriction('$S1P','limited','test: disciplinary review')"
R "$ADM" "select set_capability_denial('$S1P','view_grades',true,'test: disciplinary review')"
echo "student grades (expect 0):"; R "$S1" "select count(*) from grades"
echo "student profile still readable (expect 1):"; R "$S1" "select count(*) from students"
echo "student edits own email (expect rows: 1, edit_profile is not denied):"; R "$S1" "with u as (update persons set email='a@b.test' where id='$S1P' returning 1) select 'rows: '||count(*) from u"
echo "student notice (expect limited + denied list):"; R "$S1" "select * from my_restriction()"
echo "== lift denial, back to normal"
R "$ADM" "select set_capability_denial('$S1P','view_grades',false,'review finished')"
R "$ADM" "select set_person_restriction('$S1P','normal','review finished')"
echo "student grades again (expect 1):"; R "$S1" "select count(*) from grades"
echo "== teacher loses grade permission on own course"
R "$ADM" "select set_capability_denial('$TUP','grades',true,'test: grade dispute pending')"
echo "teacher updates grade (expect rows: 0):"; R "$TU" "$UPD"
R "$ADM" "select set_capability_denial('$TUP','grades',false,'dispute closed')"
echo "teacher updates grade again (expect rows: 1):"; R "$TU" "$UPD"
echo "teacher cannot restrict others (expect 'only the university admin'):"; R "$TU" "select set_person_restriction('$S1P','blocked','x test')"
echo "== admin grants teacher a permission, change is audited"
$P -c "update teachers set permissions = array_append(permissions,'exams') where person_id='$TUP'" >/dev/null
echo "audit rows for permission change (expect 1):"; $P -c "select count(*) from audit_log where action='teacher.permissions_changed'"
echo "== blocked: no access, but notice and appeal still work"
R "$ADM" "select set_person_restriction('$S1P','blocked','test: payment dispute')"
echo "student reads persons (expect 0):"; R "$S1" "select count(*) from persons"
echo "student notice (expect blocked message):"; R "$S1" "select level, message from my_restriction()"
echo "student appeals (expect uuid):"; R "$S1" "select length(submit_appeal('أطلب مراجعة القرار لأنه غير صحيح')::text)"
APP=$($P -c "select id from restriction_appeals where status='pending' limit 1")
echo "teacher cannot decide appeal (expect 'only the university admin'):"; R "$TU" "select decide_appeal('$APP', true)"
echo "admin accepts appeal (expect ok):"; R "$ADM" "select decide_appeal('$APP', true)"
echo "student access restored (expect 2: self and own teacher):"; R "$S1" "select count(*) from persons"
echo "== internal log has reasons (admin sees, student does not)"
echo "admin reads log (expect >=4):"; R "$ADM" "select count(*) from person_restriction_log"
echo "student reads log (expect 0):"; R "$S1" "select count(*) from person_restriction_log"
echo "== done"
