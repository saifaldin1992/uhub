#!/usr/bin/env node
/*
 * uhub import script — validates CSV files against docs/import-standard.md
 *
 * Usage:
 *   node tools/import.js [--dir templates] [--out out] [--strict]
 *
 * Outputs:
 *   <out>/data.json    accepted rows, grouped by file (only if no errors, or without --strict)
 *   <out>/report.json  per-file counts, every error (file, line, column, message), generated uids
 * Exit code: 0 = no errors, 2 = errors found, 1 = fatal (bad arguments / unreadable directory)
 */
'use strict';
const fs = require('fs');
const path = require('path');

/* ---------- arguments ---------- */
const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : def; };
const DIR = path.resolve(opt('--dir', 'templates'));
const OUT = path.resolve(opt('--out', 'out'));
const STRICT = args.includes('--strict');

/* ---------- spec ---------- */
const SPEC = {
  institutions:   ['code','name','gov_code','type'],
  faculties:      ['institution_code','code','name'],
  students:       ['uid','full_name','email','phone','gov_code','institution_code','faculty_code','enrollment_year','level','grade','status'],
  teachers:       ['uid','full_name','email','phone','institution_code','faculty_code','hire_year','permissions'],
  courses:        ['code','institution_code','faculty_code','name','credits','teacher_uid'],
  class_schedule: ['course_code','day','start','end','room'],
  exam_schedule:  ['course_code','exam_date','start','room'],
  enrollments:    ['student_uid','course_code','semester'],
  grades:         ['student_uid','course_code','semester','score','published'],
  attendance:     ['student_uid','course_code','on_date','status'],
};
const GOV_CODES = Array.from({length:19}, (_,i) => String(i+1).padStart(2,'0'));
const INST_TYPES = ['university','institute','college','school'];
const PERMS = ['grades','attendance','assignments','announcements','exams'];
const GRADE_COUNT = {'01':6,'02':3,'03':3};   // school stages: primary, intermediate, secondary
const STUDENT_STATUS = ['active','suspended','graduated','withdrawn'];
const ATT_STATUS = ['present','absent','excused'];

/* ---------- helpers ---------- */
const report = { files:{}, errors:[], generated_uids:[] };
const data = {};
function err(file, line, column, message){ report.errors.push({file, line, column, message}); }

function luhnCheck(p){ let s=0, d=true; for(let i=p.length-1;i>=0;i--){ let x=+p[i]; if(d){ x*=2; if(x>9) x-=9; } s+=x; d=!d; } return String((10-s%10)%10); }
function isStudentUid(u){ return /^[0-8]\d{15}$/.test(u) && luhnCheck(u.slice(0,15))===u[15]; }
function isTeacherUid(u){ return /^9\d{15}$/.test(u) && luhnCheck(u.slice(0,15))===u[15]; }
function isDate(s){ if(!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false; const d=new Date(s+'T00:00:00Z'); return !isNaN(d) && d.toISOString().slice(0,10)===s; }
function isTime(s){ return /^([01]\d|2[0-3]):[0-5]\d$/.test(s); }
function toMin(s){ const [h,m]=s.split(':').map(Number); return h*60+m; }
function isEmail(s){ return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s); }
function isInt(s){ return /^\d+$/.test(s); }

/* RFC-4180 style CSV parser with BOM and quoted fields */
function parseCSV(text){
  text = text.replace(/^﻿/, '');
  const rows = []; let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++){
    const c = text[i];
    if (q){
      if (c === '"'){ if (text[i+1] === '"'){ field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\r') { /* ignore */ }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field.length || row.length){ row.push(field); rows.push(row); }
  return rows.filter(r => !(r.length === 1 && r[0].trim() === ''));
}

/* Reads one file. Returns { records: [{line, v}] } or null if missing. */
function readFile(name){
  const file = path.join(DIR, name + '.csv');
  if (!fs.existsSync(file)){ report.files[name] = { status:'missing' }; return null; }
  const rows = parseCSV(fs.readFileSync(file, 'utf8'));
  const header = (rows[0] || []).map(h => h.trim());
  const expected = SPEC[name];
  const missingCols = expected.filter(c => !header.includes(c));
  const extraCols = header.filter(c => !expected.includes(c));
  missingCols.forEach(c => err(name+'.csv', 1, c, 'missing required column'));
  extraCols.forEach(c => err(name+'.csv', 1, c, 'unknown column'));
  const records = rows.slice(1).map((r, i) => {
    const v = {};
    header.forEach((h, j) => { v[h] = (r[j] ?? '').trim(); });
    return { line: i + 2, v };
  });
  report.files[name] = { status:'read', rows: records.length, accepted: 0, rejected: 0 };
  return records;
}

/* Marks a row rejected if any error was added for it. */
function track(name, before){
  const newErrs = report.errors.length - before;
  return newErrs === 0;
}

/* ---------- validators ---------- */
function validateInstitutions(recs){
  const out = []; const codes = new Set();
  for (const {line, v} of recs){
    const b = report.errors.length; const F = 'institutions.csv';
    if (!/^\d{3}$/.test(v.code)) err(F,line,'code','must be 3 digits');
    else if (codes.has(v.code)) err(F,line,'code',`duplicate code ${v.code}`);
    if (!v.name) err(F,line,'name','required');
    if (!GOV_CODES.includes(v.gov_code)) err(F,line,'gov_code','unknown governorate code');
    if (!INST_TYPES.includes(v.type)) err(F,line,'type',`must be one of ${INST_TYPES.join(', ')}`);
    if (track(F, b)){ codes.add(v.code); out.push({code:v.code,name:v.name,gov_code:v.gov_code,type:v.type}); }
  }
  return out;
}

function validateFaculties(recs, insts){
  const out = []; const keys = new Set();
  const instMap = new Map(insts.map(i => [i.code, i]));
  for (const {line, v} of recs){
    const b = report.errors.length; const F = 'faculties.csv';
    if (!instMap.has(v.institution_code)) err(F,line,'institution_code','unknown institution');
    if (!/^\d{2}$/.test(v.code)) err(F,line,'code','must be 2 digits');
    const key = v.institution_code + '|' + v.code;
    if (keys.has(key)) err(F,line,'code','duplicate faculty code in institution');
    if (!v.name) err(F,line,'name','required');
    if (track(F, b)){ keys.add(key); out.push({institution_code:v.institution_code,code:v.code,name:v.name}); }
  }
  return out;
}

/* Assigns or checks student uids. Counters continue from the highest sequence already present. */
function validateStudents(recs, insts, facs){
  const F = 'students.csv'; const out = [];
  const instMap = new Map(insts.map(i => [i.code, i]));
  const facSet = new Set(facs.map(f => f.institution_code + '|' + f.code));
  const uids = new Set(); const emails = new Set();
  const counters = new Map();
  const key = (y,i,f) => `${y}|${i}|${f}`;

  // pass 1: provided uids initialise counters
  for (const {v} of recs){
    if (v.uid && isStudentUid(v.uid)){
      const k = key(v.uid.slice(0,4), v.uid.slice(6,9), v.uid.slice(9,11));
      counters.set(k, Math.max(counters.get(k)||0, parseInt(v.uid.slice(11,15),10)));
    }
  }
  for (const {line, v} of recs){
    const b = report.errors.length;
    if (!v.full_name) err(F,line,'full_name','required');
    if (v.email && !isEmail(v.email)) err(F,line,'email','invalid email');
    if (v.email && emails.has(v.email.toLowerCase())) err(F,line,'email','duplicate email');
    if (!GOV_CODES.includes(v.gov_code)) err(F,line,'gov_code','unknown governorate code');
    const inst = instMap.get(v.institution_code);
    if (!inst) err(F,line,'institution_code','unknown institution');
    if (inst && v.gov_code && v.gov_code !== inst.gov_code) err(F,line,'gov_code',`must match institution governorate (${inst.gov_code})`);
    if (!facSet.has(v.institution_code + '|' + v.faculty_code)) err(F,line,'faculty_code','unknown faculty for this institution');
    if (!/^\d{4}$/.test(v.enrollment_year)) err(F,line,'enrollment_year','must be 4 digits');
    if (v.level && !isInt(v.level)) err(F,line,'level','must be a whole number');
    if (STUDENT_STATUS.length && v.status && !STUDENT_STATUS.includes(v.status)) err(F,line,'status',`must be one of ${STUDENT_STATUS.join(', ')}`);
    if (inst){
      if (inst.type === 'school'){
        const max = GRADE_COUNT[v.faculty_code];
        if (!v.grade) err(F,line,'grade','required for schools');
        else if (!isInt(v.grade) || +v.grade < 1 || +v.grade > (max||0)) err(F,line,'grade',`must be 1–${max||0} for this stage`);
      } else if (v.grade) err(F,line,'grade','only for schools');
    }
    let uid = v.uid;
    if (!uid && /^\d{4}$/.test(v.enrollment_year) && v.gov_code && inst){
      const k = key(v.enrollment_year, v.institution_code, v.faculty_code);
      const seq = (counters.get(k)||0) + 1; counters.set(k, seq);
      if (seq > 9999) err(F,line,'uid','sequence overflow (more than 9999 students)');
      else {
        const p = `${v.enrollment_year}${v.gov_code}${v.institution_code}${v.faculty_code}${String(seq).padStart(4,'0')}`;
        uid = p + luhnCheck(p);
        report.generated_uids.push({file:F, line, uid});
      }
    } else if (uid && !isStudentUid(uid)) err(F,line,'uid','invalid unified student number (length, prefix or check digit)');
    else if (uid){
      const expect = uid.slice(0,4)===v.enrollment_year && uid.slice(4,6)===v.gov_code && uid.slice(6,9)===v.institution_code && uid.slice(9,11)===v.faculty_code;
      if (!expect) err(F,line,'uid','does not match enrollment_year / gov_code / institution_code / faculty_code');
    }
    if (uid){ if (uids.has(uid)) err(F,line,'uid','duplicate uid'); uids.add(uid); }
    if (track(F, b)){
      if (v.email) emails.add(v.email.toLowerCase());
      out.push({uid, full_name:v.full_name, email:v.email, phone:v.phone, gov_code:v.gov_code, institution_code:v.institution_code,
                faculty_code:v.faculty_code, enrollment_year:v.enrollment_year, level:v.level?+v.level:null,
                grade:v.grade?+v.grade:null, status:v.status||'active'});
    }
  }
  return { out, uids };
}

function validateTeachers(recs, insts, facs, studentUids){
  const F = 'teachers.csv'; const out = []; const uids = new Set(); const emails = new Set();
  const instMap = new Map(insts.map(i => [i.code, i]));
  const facSet = new Set(facs.map(f => f.institution_code + '|' + f.code));
  const counters = new Map(); const key = (y,i,f) => `${y}|${i}|${f}`;
  for (const {v} of recs){
    if (v.uid && isTeacherUid(v.uid)){
      const k = key(v.uid.slice(1,5), v.uid.slice(7,10), v.uid.slice(10,12));
      counters.set(k, Math.max(counters.get(k)||0, parseInt(v.uid.slice(12,15),10)));
    }
  }
  for (const {line, v} of recs){
    const b = report.errors.length;
    if (!v.full_name) err(F,line,'full_name','required');
    if (v.email && !isEmail(v.email)) err(F,line,'email','invalid email');
    if (v.email && emails.has(v.email.toLowerCase())) err(F,line,'email','duplicate email');
    const inst = instMap.get(v.institution_code);
    if (!inst) err(F,line,'institution_code','unknown institution');
    if (!facSet.has(v.institution_code + '|' + v.faculty_code)) err(F,line,'faculty_code','unknown faculty for this institution');
    if (!/^\d{4}$/.test(v.hire_year)) err(F,line,'hire_year','must be 4 digits');
    const perms = v.permissions ? v.permissions.split(';').map(s => s.trim()).filter(Boolean) : [];
    for (const p of perms) if (!PERMS.includes(p)) err(F,line,'permissions',`unknown permission "${p}"`);
    let uid = v.uid;
    if (!uid && inst && /^\d{4}$/.test(v.hire_year)){
      const k = key(v.hire_year, v.institution_code, v.faculty_code);
      const seq = (counters.get(k)||0) + 1; counters.set(k, seq);
      if (seq > 999) err(F,line,'uid','sequence overflow (more than 999 teachers)');
      else {
        const p = `9${v.hire_year}${inst.gov_code}${v.institution_code}${v.faculty_code}${String(seq).padStart(3,'0')}`;
        uid = p + luhnCheck(p);
        report.generated_uids.push({file:F, line, uid});
      }
    } else if (uid && !isTeacherUid(uid)) err(F,line,'uid','invalid unified staff number (must start with 9, 16 digits, valid check digit)');
    else if (uid){
      const expect = uid.slice(1,5)===v.hire_year && uid.slice(7,10)===v.institution_code && uid.slice(10,12)===v.faculty_code && (!inst || uid.slice(5,7)===inst.gov_code);
      if (!expect) err(F,line,'uid','does not match hire_year / institution / faculty / governorate');
    }
    if (uid){ if (uids.has(uid) || studentUids.has(uid)) err(F,line,'uid','duplicate uid'); uids.add(uid); }
    if (track(F, b)){
      if (v.email) emails.add(v.email.toLowerCase());
      out.push({uid, full_name:v.full_name, email:v.email, phone:v.phone, institution_code:v.institution_code,
                faculty_code:v.faculty_code, hire_year:v.hire_year, permissions:perms});
    }
  }
  return { out, uids };
}

function validateCourses(recs, insts, facs, teacherUids){
  const F='courses.csv'; const out=[]; const codes=new Set();
  const instMap = new Map(insts.map(i=>[i.code,i]));
  const facSet = new Set(facs.map(f=>f.institution_code+'|'+f.code));
  const teacherInst = new Map();
  for (const t of teacherUids.list) teacherInst.set(t.uid, t.institution_code);
  for (const {line,v} of recs){
    const b=report.errors.length;
    if (!instMap.has(v.institution_code)) err(F,line,'institution_code','unknown institution');
    if (!facSet.has(v.institution_code+'|'+v.faculty_code)) err(F,line,'faculty_code','unknown faculty for this institution');
    if (!v.code) err(F,line,'code','required');
    const k=v.institution_code+'|'+v.code;
    if (v.code && codes.has(k)) err(F,line,'code','duplicate course code in institution');
    if (!v.name) err(F,line,'name','required');
    if (!isInt(v.credits)) err(F,line,'credits','must be a whole number');
    if (v.teacher_uid){
      if (!teacherInst.has(v.teacher_uid)) err(F,line,'teacher_uid','unknown teacher uid');
      else if (teacherInst.get(v.teacher_uid)!==v.institution_code) err(F,line,'teacher_uid','teacher belongs to another institution');
    }
    if (track(F,b)){ codes.add(k); out.push({code:v.code,institution_code:v.institution_code,faculty_code:v.faculty_code,name:v.name,credits:+v.credits,teacher_uid:v.teacher_uid||null}); }
  }
  return out;
}

function validateSchedules(classRecs, examRecs, courses){
  const courseSet = new Set(courses.map(c=>c.code));
  const cls=[]; const exs=[];
  const F1='class_schedule.csv', F2='exam_schedule.csv';
  for (const {line,v} of classRecs||[]){
    const b=report.errors.length;
    if (!courseSet.has(v.course_code)) err(F1,line,'course_code','unknown course');
    if (!/^[0-6]$/.test(v.day)) err(F1,line,'day','must be 0 (Sunday) to 6 (Saturday)');
    if (!isTime(v.start)) err(F1,line,'start','must be HH:MM (24h)');
    if (!isTime(v.end)) err(F1,line,'end','must be HH:MM (24h)');
    if (isTime(v.start) && isTime(v.end) && toMin(v.end)<=toMin(v.start)) err(F1,line,'end','must be after start');
    if (track(F1,b)) cls.push({course_code:v.course_code,day:+v.day,start:v.start,end:v.end,room:v.room||null});
  }
  for (const {line,v} of examRecs||[]){
    const b=report.errors.length;
    if (!courseSet.has(v.course_code)) err(F2,line,'course_code','unknown course');
    if (!isDate(v.exam_date)) err(F2,line,'exam_date','must be a real date YYYY-MM-DD');
    if (!isTime(v.start)) err(F2,line,'start','must be HH:MM (24h)');
    if (track(F2,b)) exs.push({course_code:v.course_code,exam_date:v.exam_date,start:v.start,room:v.room||null});
  }
  return { cls, exs };
}

function validateEnrollGradesAtt(enrRecs, gradeRecs, attRecs, studentUids, courses){
  const courseMap = new Map(courses.map(c=>[c.code,c]));
  const F1='enrollments.csv', F2='grades.csv', F3='attendance.csv';
  const enr=[], grd=[], att=[];
  const enrolled = new Set();
  const studentInst = new Map(); // filled by caller via studentUids map
  for (const {line,v} of enrRecs||[]){
    const b=report.errors.length;
    if (!studentUids.has(v.student_uid)) err(F1,line,'student_uid','unknown student uid');
    if (!courseMap.has(v.course_code)) err(F1,line,'course_code','unknown course');
    if (!/^\d{4}-[12]$/.test(v.semester)) err(F1,line,'semester','must be YYYY-1 or YYYY-2');
    const k=v.student_uid+'|'+v.course_code+'|'+v.semester;
    if (enrolled.has(k)) err(F1,line,'student_uid','duplicate enrollment');
    if (courseMap.has(v.course_code) && studentUids.has(v.student_uid)){
      const c=courseMap.get(v.course_code), s=studentUids.get(v.student_uid);
      if (c.institution_code!==s.institution_code) err(F1,line,'course_code','course belongs to another institution');
    }
    if (track(F1,b)){ enrolled.add(k); enr.push({student_uid:v.student_uid,course_code:v.course_code,semester:v.semester}); }
  }
  for (const {line,v} of gradeRecs||[]){
    const b=report.errors.length;
    if (!studentUids.has(v.student_uid)) err(F2,line,'student_uid','unknown student uid');
    if (!courseMap.has(v.course_code)) err(F2,line,'course_code','unknown course');
    if (!/^\d{4}-[12]$/.test(v.semester)) err(F2,line,'semester','must be YYYY-1 or YYYY-2');
    if (!enrolled.has(v.student_uid+'|'+v.course_code+'|'+v.semester)) err(F2,line,'student_uid','student is not enrolled in this course for this semester');
    const sc=Number(v.score);
    if (v.score==='' || isNaN(sc) || sc<0 || sc>100) err(F2,line,'score','must be a number 0–100');
    if (v.published && !['yes','no'].includes(v.published)) err(F2,line,'published','must be yes or no');
    if (track(F2,b)) grd.push({student_uid:v.student_uid,course_code:v.course_code,semester:v.semester,score:sc,published:v.published==='yes'});
  }
  for (const {line,v} of attRecs||[]){
    const b=report.errors.length;
    if (!studentUids.has(v.student_uid)) err(F3,line,'student_uid','unknown student uid');
    if (!courseMap.has(v.course_code)) err(F3,line,'course_code','unknown course');
    if (!isDate(v.on_date)) err(F3,line,'on_date','must be a real date YYYY-MM-DD');
    if (!ATT_STATUS.includes(v.status)) err(F3,line,'status',`must be one of ${ATT_STATUS.join(', ')}`);
    if (track(F3,b)) att.push({student_uid:v.student_uid,course_code:v.course_code,on_date:v.on_date,status:v.status});
  }
  return {enr,grd,att};
}

/* ---------- run ---------- */
function main(){
  if (!fs.existsSync(DIR)){ console.error(`directory not found: ${DIR}`); process.exit(1); }

  const instRecs = readFile('institutions');
  const insts = instRecs ? validateInstitutions(instRecs) : [];
  const facRecs = readFile('faculties');
  const facs = facRecs ? validateFaculties(facRecs, insts) : [];

  const stRecs = readFile('students');
  const st = stRecs ? validateStudents(stRecs, insts, facs) : {out:[], uids:new Set()};
  const tRecs = readFile('teachers');
  const te = tRecs ? validateTeachers(tRecs, insts, facs, st.uids) : {out:[], uids:new Set()};

  const crsRecs = readFile('courses');
  const crs = crsRecs ? validateCourses(crsRecs, insts, facs, {list: te.out}) : [];

  const cls = readFile('class_schedule');
  const exs = readFile('exam_schedule');
  const sch = validateSchedules(cls, exs, crs);

  const enr = readFile('enrollments');
  const grd = readFile('grades');
  const att = readFile('attendance');
  // map student uid -> record (for institution checks)
  const studentMap = new Map(st.out.map(s=>[s.uid,{institution_code:s.institution_code}]));
  const res = validateEnrollGradesAtt(enr, grd, att, studentMap, crs);

  // fill accepted counts
  const outputs = { institutions:insts, faculties:facs, students:st.out, teachers:te.out, courses:crs,
                    class_schedule:sch.cls, exam_schedule:sch.exs, enrollments:res.enr, grades:res.grd, attendance:res.att };
  for (const [name, rows] of Object.entries(outputs)){
    const f = report.files[name]; if (f && f.status==='read'){ f.accepted = rows.length; f.rejected = f.rows - rows.length; }
  }
  report.summary = { errors: report.errors.length, generated_uids: report.generated_uids.length, ok: report.errors.length===0 };

  fs.mkdirSync(OUT, {recursive:true});
  fs.writeFileSync(path.join(OUT,'report.json'), JSON.stringify(report, null, 2), 'utf8');
  if (!STRICT || report.errors.length===0){
    fs.writeFileSync(path.join(OUT,'data.json'), JSON.stringify(outputs, null, 2), 'utf8');
  } else if (fs.existsSync(path.join(OUT,'data.json'))) fs.unlinkSync(path.join(OUT,'data.json'));

  // console summary
  for (const [name, f] of Object.entries(report.files)){
    if (f.status==='missing') console.log(`  ${name.padEnd(15)} skipped (file not found)`);
    else console.log(`  ${name.padEnd(15)} rows=${String(f.rows).padStart(4)} accepted=${String(f.accepted).padStart(4)} rejected=${f.rejected}`);
  }
  console.log(`\nerrors: ${report.errors.length}   generated uids: ${report.generated_uids.length}`);
  for (const e of report.errors.slice(0,50)) console.log(`  ${e.file}:${e.line} [${e.column}] ${e.message}`);
  if (report.errors.length>50) console.log(`  ... ${report.errors.length-50} more in ${path.join(OUT,'report.json')}`);
  if (STRICT && report.errors.length) console.log('\n--strict: data.json was not written.');
  console.log(`\nreport: ${path.join(OUT,'report.json')}`);
  process.exit(report.errors.length ? 2 : 0);
}
main();
