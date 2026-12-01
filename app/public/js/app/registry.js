// Every screen that can appear in the side menu. Each module exports view() → HTML and an optional bind().
import * as home from '../features/home/home.js';
import * as schedule from '../features/study/schedule.js';
import * as exams from '../features/study/exams.js';
import * as grades from '../features/study/grades.js';
import * as courses from '../features/teaching/courses.js';
import * as appeals from '../features/admin/appeals.js';
import * as owner from '../features/owner/dashboard.js';
import * as institutions from '../features/owner/institutions.js';
import * as requests from '../features/owner/requests.js';
import * as subscriptions from '../features/owner/subscriptions.js';
import * as plans from '../features/owner/plans.js';
import * as notices from '../features/owner/notices.js';
import * as platformlog from '../features/owner/platform-log.js';
import * as institution from '../features/owner/institution/page.js';
import * as payments from '../features/owner/payments.js';
import * as settings from '../features/owner/settings.js';
import * as instdash from '../features/institution/dashboard.js';
import * as students from '../features/institution/students.js';
import * as student from '../features/institution/student.js';
import * as teachers from '../features/institution/teachers.js';
import * as teacher from '../features/institution/teacher.js';
import * as faculties from '../features/institution/faculties.js';
import * as instcourses from '../features/institution/courses.js';
import * as course from '../features/institution/course.js';
import * as announcements from '../features/institution/announcements.js';
import * as instlog from '../features/institution/log.js';
import * as mydash from '../features/student/dashboard.js';
import * as mycourses from '../features/student/my-courses.js';
import * as myattendance from '../features/student/attendance.js';
import * as tdash from '../features/teaching/dashboard.js';
import * as tcourse from '../features/teaching/course.js';
import * as staffdash from '../features/staff/dashboard.js';
import * as staff from '../features/institution/staff.js';
import * as faculty from '../features/institution/faculty.js';
import * as studysys from '../features/institution/study-system.js';
import * as importScreen from '../features/institution/import.js';
import * as corrections from '../features/institution/corrections.js';
import * as calendar from '../features/institution/calendar.js';
import * as leaddash from '../features/leader/dashboard.js';
import * as leadstudents from '../features/leader/students.js';
import * as leadstudent from '../features/leader/student.js';
import * as leadteachers from '../features/leader/teachers.js';
import * as leadcourses from '../features/leader/courses.js';
import * as leadann from '../features/leader/announcements.js';
import * as invoice from '../features/owner/invoice.js';
import * as mfa from '../features/account/mfa.js';
import * as profile from '../features/account/profile.js';
import * as password from '../features/account/password.js';
import * as appearance from '../features/account/appearance.js';
import * as myrequests from '../features/services/requests.js';
import * as discipline from '../features/services/discipline.js';
import * as clearance from '../features/services/clearance.js';
import * as actions from '../features/services/actions.js';
import * as advisor from '../features/services/advisor.js';
import * as fees from '../features/services/fees.js';
import * as myassign from '../features/student/assignments.js';
import * as srequests from '../features/institution/requests-inbox.js';
import * as advisees from '../features/teaching/advisees.js';
import * as instnumbers from '../features/owner/numbers.js';
import * as instcard from '../features/owner/inst-card.js';
import * as recnumbers from '../features/institution/numbers.js';
import * as audit from '../features/institution/audit.js';
import * as employee from '../features/institution/employee.js';
import * as reports from '../features/institution/reports.js';
import * as cards from '../features/cards/dashboard.js';
import * as cardsearch from '../features/cards/search.js';
import * as cardperson from '../features/cards/person.js';
import * as cardprint from '../features/cards/print.js';
import * as cardlist from '../features/cards/list.js';
import * as cardlog from '../features/cards/log.js';
import * as cardsettings from '../features/cards/settings.js';
import * as mycard from '../features/account/mycard.js';
import * as accesszones from '../features/access/zones.js';
import * as accesspolicies from '../features/access/policies.js';
import * as accessgrants from '../features/access/grants.js';
import * as accessdevices from '../features/access/devices.js';
import * as accessevents from '../features/access/events.js';
import * as accesselevators from '../features/access/elevators.js';
import * as platformerrors from '../features/owner/errors.js';
import * as accountsec from '../features/security/accounts.js';
import * as fields from '../features/institution/fields.js';
import * as lists from '../features/institution/lists.js';
import * as gradetpl from '../features/institution/grade-template.js';
import * as sections from '../features/institution/sections.js';

export const SCREENS = {
  home, mydash, mycourses, myattendance, schedule, exams, grades, courses, tdash, tcourse,
  staffdash, staff, faculty, studysys, corrections, calendar, import: importScreen, appeals,
  leaddash, leadstudents, leadstudent, leadteachers, leadcourses, leadann,
  instdash, students, student, teachers, teacher, faculties, instcourses, course, announcements, instlog,
  owner, institutions, institution, requests, subscriptions, payments, plans, notices, platformlog, settings,
  invoice, profile, password, mfa, appearance,
  myrequests, discipline, clearance, actions, advisor, fees, progress: mycourses, expected: grades, myassign, srequests, advisees,
  instnumbers, instcard, recnumbers, audit, employee, reports,
  cards, cardsearch, cardperson, cardprint, cardlist, cardlog, cardsettings, mycard,
  accesszones, accesspolicies, accessgrants, accessdevices, accessevents, accesselevators, platformerrors, accountsec, fields, lists, gradetpl, sections,
};
