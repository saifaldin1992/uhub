#!/usr/bin/env node
/*
 * uhub loader — writes out/data.json (from import.js) into PostgreSQL / Supabase.
 *
 * Usage:
 *   DATABASE_URL=postgres://... IMPORT_DEFAULT_PASSWORD=... node tools/load.js [--data out/data.json] [--dry-run]
 *
 * All writes run in ONE transaction: either everything is loaded or nothing is.
 * --dry-run runs everything and then rolls back (use it to test against a real database).
 * Requires the schema in db/schema.sql (pgcrypto enabled, as in Supabase).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const DATA = path.resolve(opt('--data', 'out/data.json'));
const DRY = args.includes('--dry-run');
const URL = process.env.DATABASE_URL;
const DEFAULT_PW = process.env.IMPORT_DEFAULT_PASSWORD;

function fail(msg){ console.error('error: ' + msg); process.exit(1); }
if (!URL) fail('DATABASE_URL is not set');
if (!DEFAULT_PW || DEFAULT_PW.length < 8) fail('IMPORT_DEFAULT_PASSWORD must be set (8+ characters); users are asked to change it at first login');
if (!fs.existsSync(DATA)) fail(`data file not found: ${DATA} (run tools/import.js first)`);

const D = JSON.parse(fs.readFileSync(DATA, 'utf8'));
const stats = {};
const bump = (k, n = 1) => { stats[k] = (stats[k] || 0) + n; };

async function main(){
  const db = new Client({ connectionString: URL, ssl: /supabase/.test(URL) ? { rejectUnauthorized: false } : undefined });
  await db.connect();
  let step = 'begin';
  try {
    await db.query('begin');

    // 1. institutions
    step = 'institutions';
    for (const i of D.institutions || []){
      await db.query(
        `insert into institutions(code,name,gov,type) values ($1,$2,$3,$4)
         on conflict (code) do update set name=excluded.name, gov=excluded.gov, type=excluded.type`,
        [i.code, i.name, i.gov_code, i.type]);
      bump('institutions');
    }

    // 2. faculties
    step = 'faculties';
    for (const f of D.faculties || []){
      await db.query(
        `insert into faculties(institution_code,code,name) values ($1,$2,$3)
         on conflict (institution_code,code) do update set name=excluded.name`,
        [f.institution_code, f.code, f.name]);
      bump('faculties');
    }

    // 3. people: students and teachers (persons + role table + role assignment)
    step = 'students';
    for (const s of D.students || []){
      const p = await db.query(
        `insert into persons(uid,full_name,email,phone,password_hash)
         values ($1,$2,nullif($3,''),nullif($4,''), crypt($5, gen_salt('bf')))
         on conflict (uid) do update set full_name=excluded.full_name, email=excluded.email, phone=excluded.phone
         returning id`,
        [s.uid, s.full_name, s.email || '', s.phone || '', DEFAULT_PW]);
      const pid = p.rows[0].id;
      await db.query(
        `insert into students(person_id,institution_code,faculty_code,enrollment_year,level,grade,status)
         values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (person_id) do update set institution_code=excluded.institution_code, faculty_code=excluded.faculty_code,
           enrollment_year=excluded.enrollment_year, level=excluded.level, grade=excluded.grade, status=excluded.status`,
        [pid, s.institution_code, s.faculty_code, +s.enrollment_year, s.level || 1, s.grade, s.status || 'active']);
      await db.query(
        `insert into role_assignments(person_id,role,scope_type,scope_code)
         values ($1,'student','university',$2) on conflict do nothing`, [pid, s.institution_code]);
      bump('students');
    }

    step = 'teachers';
    for (const t of D.teachers || []){
      const p = await db.query(
        `insert into persons(uid,full_name,email,phone,password_hash)
         values ($1,$2,nullif($3,''),nullif($4,''), crypt($5, gen_salt('bf')))
         on conflict (uid) do update set full_name=excluded.full_name, email=excluded.email, phone=excluded.phone
         returning id`,
        [t.uid, t.full_name, t.email || '', t.phone || '', DEFAULT_PW]);
      const pid = p.rows[0].id;
      await db.query(
        `insert into teachers(person_id,institution_code,faculty_code,hire_year,permissions)
         values ($1,$2,$3,$4,$5)
         on conflict (person_id) do update set institution_code=excluded.institution_code, faculty_code=excluded.faculty_code,
           hire_year=excluded.hire_year, permissions=excluded.permissions`,
        [pid, t.institution_code, t.faculty_code, +t.hire_year, t.permissions || []]);
      await db.query(
        `insert into role_assignments(person_id,role,scope_type,scope_code)
         values ($1,'teacher','university',$2) on conflict do nothing`, [pid, t.institution_code]);
      bump('teachers');
    }

    // 4. sequence counters, so later registrations continue after the imported numbers
    step = 'counters';
    const maxSeq = new Map();
    for (const s of D.students || []){
      const k = [s.enrollment_year, s.institution_code, s.faculty_code, 'student'].join('|');
      const seq = parseInt(s.uid.slice(11, 15), 10);
      maxSeq.set(k, Math.max(maxSeq.get(k) || 0, seq));
    }
    for (const t of D.teachers || []){
      const k = [t.hire_year, t.institution_code, t.faculty_code, 'staff'].join('|');
      const seq = parseInt(t.uid.slice(12, 15), 10);
      maxSeq.set(k, Math.max(maxSeq.get(k) || 0, seq));
    }
    for (const [k, seq] of maxSeq){
      const [y, inst, fac, kind] = k.split('|');
      await db.query(
        `insert into id_counters(year,institution_code,faculty_code,kind,last_seq) values ($1,$2,$3,$4,$5)
         on conflict (year,institution_code,faculty_code,kind) do update set last_seq = greatest(id_counters.last_seq, excluded.last_seq)`,
        [+y, inst, fac, kind, seq]);
    }

    // 5. courses (teacher is referenced by uid)
    step = 'courses';
    for (const c of D.courses || []){
      await db.query(
        `insert into courses(institution_code,faculty_code,code,name,credits,teacher_id)
         values ($1,$2,$3,$4,$5,(select id from persons where uid=$6))
         on conflict (institution_code,code) do update set faculty_code=excluded.faculty_code, name=excluded.name,
           credits=excluded.credits, teacher_id=excluded.teacher_id`,
        [c.institution_code, c.faculty_code, c.code, c.name, c.credits, c.teacher_uid]);
      bump('courses');
    }
    // course id lookup by code (class_schedule and exam_schedule refer to courses by code only)
    const courseRows = await db.query(
      `select id, code from courses where institution_code = any($1::char(3)[])`,
      [[...new Set((D.courses || []).map(c => c.institution_code))]]);
    const courseId = new Map();
    for (const r of courseRows.rows){
      if (courseId.has(r.code)) fail(`course code ${r.code} exists in more than one institution in this import; the schedule file cannot tell them apart`);
      courseId.set(r.code, r.id);
    }
    const touchedCourses = new Set((D.courses || []).map(c => courseId.get(c.code)).filter(Boolean));

    // 6. class schedule: replace the timetable of each course that appears in the file
    step = 'class_schedule';
    const schedCourses = new Set((D.class_schedule || []).map(x => x.course_code));
    for (const code of schedCourses){
      if (!courseId.has(code)) fail(`class_schedule refers to unknown course ${code}`);
      await db.query('delete from class_meetings where course_id=$1', [courseId.get(code)]);
    }
    for (const m of D.class_schedule || []){
      await db.query(
        `insert into class_meetings(course_id,day_of_week,start_time,end_time,room) values ($1,$2,$3,$4,$5)`,
        [courseId.get(m.course_code), m.day, m.start, m.end, m.room]);
      bump('class_meetings');
    }

    // 7. exam schedule: replace the exams of each course that appears in the file
    step = 'exam_schedule';
    const examCourses = new Set((D.exam_schedule || []).map(x => x.course_code));
    for (const code of examCourses){
      if (!courseId.has(code)) fail(`exam_schedule refers to unknown course ${code}`);
      await db.query('delete from exams where course_id=$1', [courseId.get(code)]);
    }
    for (const e of D.exam_schedule || []){
      await db.query(`insert into exams(course_id,exam_date,start_time,room) values ($1,$2,$3,$4)`,
        [courseId.get(e.course_code), e.exam_date, e.start, e.room]);
      bump('exams');
    }

    // 8. enrollments, grades, attendance (students are referenced by uid)
    step = 'enrollments';
    const personId = new Map((await db.query('select id, uid from persons')).rows.map(r => [r.uid, r.id]));
    const pid = uid => { if (!personId.has(uid)) fail(`unknown student uid ${uid}`); return personId.get(uid); };
    const cid = code => { if (!courseId.has(code)) fail(`unknown course ${code}`); return courseId.get(code); };
    for (const e of D.enrollments || []){
      await db.query(`insert into enrollments(student_id,course_id,semester) values ($1,$2,$3) on conflict do nothing`,
        [pid(e.student_uid), cid(e.course_code), e.semester]);
      bump('enrollments');
    }
    step = 'grades';
    for (const g of D.grades || []){
      await db.query(
        `insert into grades(student_id,course_id,semester,score,published) values ($1,$2,$3,$4,$5)
         on conflict (student_id,course_id,semester) do update set score=excluded.score, published=excluded.published`,
        [pid(g.student_uid), cid(g.course_code), g.semester, g.score, g.published]);
      bump('grades');
    }
    step = 'attendance';
    for (const a of D.attendance || []){
      await db.query(
        `insert into attendance(student_id,course_id,on_date,status)
         select $1,$2,$3,$4 where not exists (select 1 from attendance where student_id=$1 and course_id=$2 and on_date=$3)`,
        [pid(a.student_uid), cid(a.course_code), a.on_date, a.status]);
      bump('attendance');
    }

    // 9. audit entry
    step = 'audit';
    await db.query(`insert into audit_log(actor_id,action,target,details) values (null,'import.load',$1,$2)`,
      [path.basename(DATA), JSON.stringify(stats)]);

    if (DRY){ await db.query('rollback'); console.log('dry run: rolled back'); }
    else { await db.query('commit'); console.log('committed'); }
    console.log(JSON.stringify(stats, null, 2));
  } catch (e){
    await db.query('rollback').catch(() => {});
    console.error(`failed at step "${step}": ${e.message}`);
    if (e.detail) console.error('detail: ' + e.detail);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
}
main();
