-- uhub 0011: institution admin panel — targeted announcements, editing a person's details, institution summary.
-- Additive only: compatible with the previous app version.

-- ---------- announcements: audience + post/delete through audited functions ----------
alter table announcements add column if not exists audience text not null default 'all'
  check (audience in ('all','students','teachers'));

-- members see announcements meant for them; the admin sees all of the institution's announcements
drop policy if exists ann_select on announcements;
create policy ann_select on announcements for select using (
  has_role('university_admin', institution_code)
  or (member_institution(institution_code) and (
        audience = 'all'
     or (audience = 'students' and exists (select 1 from students s where s.person_id = current_person_id()
                                            and s.institution_code = announcements.institution_code))
     or (audience = 'teachers' and exists (select 1 from teachers t where t.person_id = current_person_id()
                                            and t.institution_code = announcements.institution_code)))));

create or replace function admin_post_announcement(p_inst char, p_title text, p_body text, p_audience text)
returns uuid language plpgsql security definer set search_path = public as $$
declare aid uuid;
begin
  if not has_role('university_admin', p_inst) then raise exception 'only the university admin can post announcements'; end if;
  if coalesce(length(trim(p_title)), 0) < 3 then raise exception 'a title is required'; end if;
  if p_audience not in ('all','students','teachers') then raise exception 'unknown audience'; end if;
  insert into announcements(institution_code, author_id, title, body, audience)
  values (p_inst, current_person_id(), trim(p_title), nullif(trim(p_body), ''), p_audience) returning id into aid;
  perform log_audit('announcement.posted', aid::text, jsonb_build_object('title', trim(p_title), 'audience', p_audience), p_inst);
  return aid;
end $$;

create or replace function admin_delete_announcement(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare inst char(3); t text;
begin
  select institution_code, title into inst, t from announcements where id = p_id;
  if inst is null then raise exception 'announcement not found'; end if;
  if not has_role('university_admin', inst) then raise exception 'only the university admin can remove announcements'; end if;
  delete from announcements where id = p_id;
  perform log_audit('announcement.deleted', p_id::text, jsonb_build_object('title', t), inst);
end $$;

-- ---------- the admin edits a member's name and contact details (the unified number never changes) ----------
create or replace function admin_update_person(p_person uuid, p_name text, p_email text, p_phone text)
returns void language plpgsql security definer set search_path = public as $$
declare inst char(3);
begin
  inst := admin_of_person(p_person);
  if coalesce(length(trim(p_name)), 0) < 3 then raise exception 'full name is required'; end if;
  if nullif(trim(p_email), '') is not null and trim(p_email) !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'invalid e-mail'; end if;
  update persons set full_name = trim(p_name), email = nullif(trim(p_email), ''), phone = nullif(trim(p_phone), '')
  where id = p_person;
  perform log_audit('person.updated', p_person::text, jsonb_build_object('name', trim(p_name)), inst);
end $$;

-- ---------- institution summary for the admin dashboard (counts only) ----------
create or replace function admin_institution_summary(p_inst char)
returns table(students bigint, active_students bigint, teachers bigint, courses bigint, faculties bigint,
              restricted bigint, pending_appeals bigint, max_students int, max_teachers int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not has_role('university_admin', p_inst) then raise exception 'only the university admin can view this summary'; end if;
  return query select
    (select count(*) from students s where s.institution_code = p_inst),
    (select count(*) from students s where s.institution_code = p_inst and s.status = 'active'),
    (select count(*) from teachers t where t.institution_code = p_inst),
    (select count(*) from courses c where c.institution_code = p_inst),
    (select count(*) from faculties f where f.institution_code = p_inst),
    (select count(*) from persons p where p.restriction <> 'normal' and person_institution(p.id) = p_inst),
    (select count(*) from restriction_appeals a where a.status = 'pending' and person_institution(a.person_id) = p_inst),
    (select pl.max_students from subscriptions su join plans pl on pl.code = su.plan_code where su.institution_code = p_inst),
    (select pl.max_teachers from subscriptions su join plans pl on pl.code = su.plan_code where su.institution_code = p_inst);
end $$;

-- ---------- execution rights ----------
revoke execute on function admin_post_announcement(char, text, text, text), admin_delete_announcement(uuid),
  admin_update_person(uuid, text, text, text), admin_institution_summary(char) from public, anon;
grant execute on function admin_post_announcement(char, text, text, text), admin_delete_announcement(uuid),
  admin_update_person(uuid, text, text, text), admin_institution_summary(char) to authenticated;
grant execute on all functions in schema public to service_role;
