-- WAREE information: member profiles and water-only polls (2026-12-13)
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run. Safe to run again.
-- Also folded into supabase/schema.sql for fresh projects.

-- ---------------------------------------------------------------------------
-- Profiles: a public page per member (#member/<handle>), like a forum profile.
-- Public: handle, display name, Google picture, member since. The auth user id stays private.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  handle text not null unique default substr(replace(gen_random_uuid()::text, '-', ''), 1, 10),
  display_name text not null check (char_length(display_name) between 1 and 40),
  avatar_url text check (avatar_url is null or (avatar_url ~ '^https://' and char_length(avatar_url) <= 500)),
  member_since timestamptz not null default now()
);

alter table public.profiles enable row level security;
drop policy if exists "profiles readable" on public.profiles;
create policy "profiles readable" on public.profiles for select to anon, authenticated using (true);
revoke all on public.profiles from public, anon, authenticated;
grant select (handle, display_name, avatar_url, member_since) on public.profiles to anon, authenticated;

-- Name and picture from the sign-in provider (Google gives full_name / avatar_url).
create or replace function public.profile_fields(meta jsonb, email text)
returns table (display_name text, avatar_url text)
language sql
immutable
set search_path = ''
as $$
  select
    left(coalesce(nullif(btrim(coalesce(meta ->> 'display_name', meta ->> 'full_name', meta ->> 'name')), ''), split_part(coalesce(email, 'สมาชิก'), '@', 1)), 40),
    case when coalesce(meta ->> 'avatar_url', meta ->> 'picture') ~ '^https://' then left(coalesce(meta ->> 'avatar_url', meta ->> 'picture'), 500) end
$$;

-- Called by the site after sign-in: creates or refreshes the caller's profile, returns its handle.
create or replace function public.ensure_profile()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  result text;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'ต้องเข้าสู่ระบบก่อน' using errcode = '42501';
  end if;
  insert into public.profiles (user_id, display_name, avatar_url, member_since)
    select u.id, f.display_name, f.avatar_url, u.created_at
    from auth.users u, public.profile_fields(u.raw_user_meta_data, u.email) f
    where u.id = uid
  on conflict (user_id) do update set display_name = excluded.display_name, avatar_url = excluded.avatar_url
  returning handle into result;
  return result;
end
$$;

revoke all on function public.profile_fields(jsonb, text) from public, anon, authenticated, service_role;
revoke all on function public.ensure_profile() from public, anon, authenticated, service_role;
grant execute on function public.ensure_profile() to authenticated;

-- Profiles for members who already created polls, and a public link from each poll to its creator.
insert into public.profiles (user_id, display_name, avatar_url, member_since)
  select u.id, f.display_name, f.avatar_url, u.created_at
  from auth.users u, public.profile_fields(u.raw_user_meta_data, u.email) f
  where u.id in (select created_by from public.polls)
on conflict (user_id) do nothing;

alter table public.polls add column if not exists created_by_handle text;
update public.polls p set created_by_handle = pr.handle
  from public.profiles pr where pr.user_id = p.created_by and p.created_by_handle is null;
grant select (created_by_handle) on public.polls to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Water-only polls: the question must be about water. Words that only contain "น้ำ"
-- (น้ำหนัก, น้ำใจ, น้ำตา...) do not count. src/lib/community.ts has the same list for the form.

create or replace function public.is_water_question(question text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select regexp_replace(coalesce(question, ''), 'น้ำ(หนัก|ใจ|ตา|เสียง|หอม|พริก|ปลา|จิ้ม|ผึ้ง|มูก|ลาย|นม|ส้ม|หวาน|แข็งใส|ชา|เต้าหู้)', '', 'g')
    ~ '(น้ำ|ฝน|ท่วม|แล้ง|ประปา|คลอง|เขื่อน|ทะเล|บาดาล|ชลประทาน|อุทกภัย|มลพิษ|ฝาย|บึง|หนอง|ลำธาร|พายุ|สึนามิ|ชายฝั่ง)'
$$;

revoke all on function public.is_water_question(text) from public, anon, authenticated, service_role;
grant execute on function public.is_water_question(text) to anon, authenticated;

-- create_poll: as before, plus the water rule and the creator's profile handle.
create or replace function public.create_poll(question text, options text[], display_name text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
  new_id uuid;
  cleaned text[];
  creator_handle text;
  i int;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'ต้องเข้าสู่ระบบก่อนตั้งโพล' using errcode = '42501';
  end if;
  if not public.is_google_user() then
    raise exception 'โหวตและตั้งโพลได้เฉพาะสมาชิกที่เข้าสู่ระบบด้วย Google' using errcode = '42501';
  end if;
  if not public.is_water_question(question) then
    raise exception 'โพลต้องเป็นคำถามเกี่ยวกับน้ำ เช่น น้ำประปา น้ำท่วม แม่น้ำ คลอง' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(70419, pg_catalog.hashtext(uid::text));
  select coalesce(array_agg(btrim(o)), '{}') into cleaned
    from unnest(options) as o where btrim(o) <> '';
  if array_length(cleaned, 1) is null or array_length(cleaned, 1) < 2 or array_length(cleaned, 1) > 6 then
    raise exception 'โพลต้องมีตัวเลือก 2–6 ข้อ' using errcode = '22023';
  end if;
  if (select count(*) from public.polls where created_by = uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'ตั้งโพลได้สูงสุด 5 โพลต่อวัน' using errcode = '54000';
  end if;
  creator_handle := public.ensure_profile();
  insert into public.polls (question, created_by, created_by_name, created_by_handle)
    values (btrim(question), uid, left(coalesce(nullif(btrim(display_name), ''), 'สมาชิก'), 40), creator_handle)
    returning id into new_id;
  for i in 1 .. array_length(cleaned, 1) loop
    insert into public.poll_options (poll_id, label, position) values (new_id, cleaned[i], i);
  end loop;
  return new_id;
end
$$;

revoke all on function public.create_poll(text, text[], text) from public, anon, authenticated, service_role;
grant execute on function public.create_poll(text, text[], text) to authenticated;

-- ---------------------------------------------------------------------------
-- OPTIONAL, changes existing data: hide polls already posted that are not about water
-- (for example "กินอะไรดี"). Hidden polls stay in the table and can be shown again by setting
-- is_hidden = false in Table Editor → polls. Remove the two dashes to run it.
-- update public.polls set is_hidden = true where not is_hidden and not public.is_water_question(question);
