-- uhub 0049: a course that has student records is never deleted. Deleting a course used to remove, in cascade, its
-- enrollments, attendance and exams (and leave its grades without a course). A course without any student record (created
-- by mistake) can still be deleted. Additive: the previous app version keeps working; it only gets a clear refusal.
create or replace function guard_course_delete() returns trigger language plpgsql set search_path = public as $$
begin
  if exists (select 1 from grades where course_id = old.id) or exists (select 1 from attendance where course_id = old.id)
     or exists (select 1 from enrollments where course_id = old.id) then
    raise exception 'the course has student records: it cannot be deleted';
  end if;
  return old;
end $$;
drop trigger if exists courses_guard_delete on courses;
create trigger courses_guard_delete before delete on courses for each row execute function guard_course_delete();
revoke execute on function guard_course_delete() from public, anon, authenticated;
