-- uhub 0038: cards phase 0 (docs/cards, decision C1) — the person's photo and English name live in the person's own file.
-- Photos are stored in a PRIVATE bucket, one folder per person (<person id>/<file>). A new photo replaces the current one;
-- earlier photos are kept with the time they were replaced (never deleted, D10). The registration office manages students,
-- human resources the staff categories, the institution admin everyone. Reading follows who may see the person.

-- ---------- who may edit a person's file (by the categories of their records) ----------
create or replace function can_edit_person(p uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from person_records r where r.person_id = p and r.status <> 'cancelled' and (
           has_role('university_admin', r.institution_code)
        or (r.category = 1 and has_role('registrar', r.institution_code))
        or (r.category in (2, 3, 4) and has_role('hr', r.institution_code))))
      or exists (select 1 from persons x where x.id = p and x.institution_code is not null
                 and has_role('university_admin', x.institution_code));
$$;

-- ---------- private photo storage ----------
insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('person-photos', 'person-photos', false, 1048576, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = false, file_size_limit = 1048576, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

create or replace function photo_owner(name text) returns uuid language sql immutable set search_path = public as $$
  select case when split_part(name, '/', 1) ~ '^[0-9a-f-]{36}$' then split_part(name, '/', 1)::uuid end;
$$;

drop policy if exists person_photos_upload on storage.objects;
create policy person_photos_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'person-photos' and public.can_edit_person(public.photo_owner(name)));
drop policy if exists person_photos_read on storage.objects;
create policy person_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'person-photos' and public.can_see_person(public.photo_owner(name)));
-- no update or delete policy: a stored photo is never overwritten or removed

-- ---------- the photo record ----------
create table if not exists person_photos (
  id           uuid primary key default gen_random_uuid(),
  person_id    uuid not null references persons(id),
  path         text not null unique check (photo_owner(path) = person_id),
  uploaded_by  uuid references persons(id) default current_person_id(),
  uploaded_at  timestamptz not null default now(),
  replaced_at  timestamptz
);
create unique index if not exists person_photos_current on person_photos(person_id) where replaced_at is null;
alter table person_photos enable row level security;
revoke all on person_photos from anon, authenticated;
grant select on person_photos to authenticated;
grant all on person_photos to service_role;
drop policy if exists person_photos_select on person_photos;
create policy person_photos_select on person_photos for select using (can_see_person(person_id));
drop trigger if exists person_photos_no_delete on person_photos;
create trigger person_photos_no_delete before delete on person_photos for each row execute function forbid_delete();
drop trigger if exists person_photos_audit on person_photos;
create trigger person_photos_audit after insert or update on person_photos for each row execute function audit_row();

/** The uploaded file becomes the person's current photo; the previous one is kept as replaced. */
create or replace function set_person_photo(p_person uuid, p_path text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_edit_person(p_person) then raise exception 'not allowed'; end if;
  if photo_owner(p_path) is distinct from p_person then raise exception 'the photo belongs to another person'; end if;
  if not exists (select 1 from storage.objects where bucket_id = 'person-photos' and name = p_path) then
    raise exception 'upload the photo first'; end if;
  update person_photos set replaced_at = now() where person_id = p_person and replaced_at is null;
  insert into person_photos(person_id, path) values (p_person, p_path);
end $$;

/** The English name printed on the card (the Arabic name is changed elsewhere, by the admin). */
create or replace function set_person_name_en(p_person uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare n text := nullif(regexp_replace(trim(coalesce(p_name, '')), '\s+', ' ', 'g'), '');
begin
  if not can_edit_person(p_person) then raise exception 'not allowed'; end if;
  if n is not null and (length(n) not between 3 and 120 or n !~ '^[A-Za-z][A-Za-z .''-]*$') then
    raise exception 'the English name: 3 to 120 English letters, spaces, dots, apostrophes or dashes'; end if;
  update persons set full_name_en = n where id = p_person;
  perform log_audit('person.name_en', p_person::text, jsonb_build_object('name_en', n), (select institution_code from persons where id = p_person));
end $$;

revoke execute on function can_edit_person(uuid), set_person_photo(uuid, text), set_person_name_en(uuid, text) from public, anon;
grant execute on function can_edit_person(uuid), set_person_photo(uuid, text), set_person_name_en(uuid, text), photo_owner(text)
  to authenticated;
grant execute on all functions in schema public to service_role;
