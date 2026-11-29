#!/bin/sh
# Runs the access-control checks against the local test database (see apply-test.sh).
P="psql -h /tmp/pgt -p 55432 -U postgres -d uhub_t -At -q"
ID() { $P -c "select auth_user_id from persons where full_name='$1'"; }
S1=$(ID 'أحمد علي'); S2=$(ID 'سارة محمد'); TU=$(ID 'د. سامر الخروف'); TS=$(ID 'أ. منى حسن')
ADM=$(ID 'مسؤول الجامعة'); SAFE=$(ID 'ضابط السلامة'); OWN=$(ID 'مالك المنصة')
run(){ # $1 = label, $2 = user uuid or ANON, $3 = sql
  if [ "$2" = ANON ]; then
    out=$($P -c "set role anon; $3" 2>&1 | tr '\n' ' ')
  else
    out=$($P -c "set role authenticated; do \$\$ begin perform set_config('test.uid','$2',false); end \$\$; $3" 2>&1 | grep -v '^DO$' | tr '\n' ' ')
  fi
  printf '%-58s -> %s\n' "$1" "$out"
}
run "A1 student sees own student row only (expect 1)"         "$S1" "select count(*) from students"
run "A2 student sees own published grades (expect 1)"         "$S1" "select count(*) from grades"
run "A3 student sees 2 persons: self + own teacher (expect 2)" "$S1" "select count(*) from persons"
run "B1 student cannot insert a grade (expect RLS error)"     "$S1" "insert into grades values ((select id from persons where full_name='أحمد علي'),(select id from courses where code='CS201'),'2026-1',100,true)"
run "C1 student edits own email (expect UPDATE 1)"            "$S1" "update persons set email='new@x.test' where full_name='أحمد علي'"
run "C2 student tries to change uid (expect permission denied)" "$S1" "update persons set uid='0000000000000000' where full_name='أحمد علي'"
run "D1 teacher sees only own enrolled students (expect 1)"   "$TU" "select count(*) from students"
run "D2 teacher reads grades of own course (expect 1)"        "$TU" "select count(*) from grades"
run "D3 teacher WITHOUT course updates grade (expect 0 rows)" "$TS" "update grades set score=1 where semester='2026-1'"
run "D4 teacher WITH course updates grade (expect UPDATE 1)"  "$TU" "update grades set score=90 where semester='2026-1'"
run "E1 admin sees own institution students (expect 1)"      "$ADM" "select count(*) from students"
run "E2 admin cannot read safety reports (expect 0)"         "$ADM" "select count(*) from safety_reports"
run "E3 admin grants platform_owner (expect RLS error)"      "$ADM" "insert into role_assignments(person_id,role,scope_type,scope_code) select id,'platform_owner','platform','uhub' from persons where full_name='أحمد علي'"
run "E4 admin grants dean in own institution (expect INSERT 1)" "$ADM" "insert into role_assignments(person_id,role,scope_type,scope_code) select id,'dean','university','022' from persons where full_name='أ. منى حسن'"
run "F1 platform owner sees institutions (expect 2)"         "$OWN" "select count(*) from institutions"
run "F2 platform owner cannot read student records (expect 0)" "$OWN" "select count(*) from students"
run "F3 platform owner cannot alter audit log (expect denied)" "$OWN" "update audit_log set action='x'"
run "G1 anonymous user reads students (expect denied)"       ANON "select count(*) from students"
run "H1 student files a report (expect INSERT 1)"            "$S1" "insert into safety_reports(institution_code,reporter_id,reported_id,category,description) select '022',(select id from persons where full_name='أحمد علي'),(select id from persons where full_name='د. سامر الخروف'),'harassment','test'"
run "H2 reporter sees own report (expect 1)"                  "$S1" "select count(*) from safety_reports"
run "H3 admin cannot read reports (expect 0)"                 "$ADM" "select count(*) from safety_reports"
run "H4 safety officer reads reports (expect 1)"              "$SAFE" "select count(*) from safety_reports"
run "H5 safety officer requests access (expect INSERT 1)"     "$SAFE" "insert into safety_access_requests(institution_code,report_id,requested_by,reason) select '022',id,(select id from persons where full_name='ضابط السلامة'),'case review' from safety_reports limit 1"
run "H6 admin approves another person's request (expect OK)" "$ADM" "select approve_safety_access((select id from safety_access_requests limit 1))"
run "H7 safety officer cannot approve (expect 'not allowed')" "$SAFE" "select approve_safety_access((select id from safety_access_requests limit 1))"
run "I1 log_audit by admin then admin reads it (expect 1)"    "$ADM" "select log_audit('test.event','x','{}'::jsonb,'022'); select count(*) from audit_log"
run "I2 student cannot read audit log (expect 0)"             "$S1" "select count(*) from audit_log"
echo "--- done"
echo "--- status checks"
$P -c "select 'request status: '||status||' approved_by set: '||(approved_by is not null) from safety_access_requests"
$P -c "select 'grade after D4: '||score from grades where semester='2026-1'"
