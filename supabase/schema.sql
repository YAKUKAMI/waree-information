-- WAREE information: login + community polls
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run.
-- Everyone can read polls and vote totals. Only Google sign-ins can create polls and vote,
-- one vote per account per poll. Who voted for what is never readable by other users.

create table if not exists public.polls (
  id uuid primary key default gen_random_uuid(),
  question text not null check (char_length(btrim(question)) between 5 and 200),
  created_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_by_name text not null default 'สมาชิก' check (char_length(created_by_name) between 1 and 40),
  created_at timestamptz not null default now(),
  is_hidden boolean not null default false
);

create table if not exists public.poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references public.polls (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 80),
  position smallint not null,
  unique (poll_id, id),
  unique (poll_id, position)
);

create table if not exists public.poll_votes (
  poll_id uuid not null,
  option_id uuid not null,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id),
  foreign key (poll_id, option_id) references public.poll_options (poll_id, id) on delete cascade
);

create index if not exists poll_options_poll_idx on public.poll_options (poll_id);
create index if not exists poll_votes_option_idx on public.poll_votes (option_id);
create index if not exists polls_creator_time_idx on public.polls (created_by, created_at);

alter table public.polls enable row level security;
alter table public.poll_options enable row level security;
alter table public.poll_votes enable row level security;

-- polls: readable by everyone; created only through create_poll() below
drop policy if exists "polls readable" on public.polls;
create policy "polls readable" on public.polls for select to anon, authenticated using (not is_hidden);

drop policy if exists "options readable" on public.poll_options;
create policy "options readable" on public.poll_options for select to anon, authenticated
  using (exists (select 1 from public.polls p where p.id = poll_id and not p.is_hidden));

-- votes: a user sees and writes only their own vote
drop policy if exists "own votes readable" on public.poll_votes;
create policy "own votes readable" on public.poll_votes for select to authenticated using (user_id = auth.uid());

-- Only Google accounts vote or create polls: email sign-up is not confirmed and guests used anonymous
-- sessions, so either could mint voters at will. A Google account is a verified, costly identity.
create or replace function public.is_google_user()
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((auth.jwt() -> 'app_metadata' -> 'providers') ? 'google', false)
$$;
grant execute on function public.is_google_user() to authenticated;

drop policy if exists "vote once" on public.poll_votes;
create policy "vote once" on public.poll_votes for insert to authenticated
  with check (user_id = auth.uid() and public.is_google_user() and exists (select 1 from public.polls p where p.id = poll_id and not p.is_hidden));

revoke all on public.polls, public.poll_options, public.poll_votes from public, anon, authenticated;
-- Expose only the fields the client uses; keep the poll creator's auth UUID private.
grant select (id, question, created_by_name, created_at, is_hidden) on public.polls to anon, authenticated;
grant select (id, poll_id, label, position) on public.poll_options to anon, authenticated;
grant select (poll_id, option_id, user_id) on public.poll_votes to authenticated;
grant insert (poll_id, option_id) on public.poll_votes to authenticated;

-- Vote totals per option, without revealing who voted.
create or replace function public.poll_results()
returns table (poll_id uuid, option_id uuid, votes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select o.poll_id, o.id, count(v.user_id)
  from public.poll_options o
  join public.polls p on p.id = o.poll_id and not p.is_hidden
  left join public.poll_votes v on v.option_id = o.id and v.poll_id = o.poll_id
  group by o.poll_id, o.id
$$;

-- Create a poll and its options in one step (2–6 options, at most 5 polls per user per day).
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
  i int;
begin
  -- guests vote under anonymous sessions (Auth → Allow anonymous sign-ins); only members create polls
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'ต้องเข้าสู่ระบบก่อนตั้งโพล' using errcode = '42501';
  end if;
  if not public.is_google_user() then
    raise exception 'โหวตและตั้งโพลได้เฉพาะสมาชิกที่เข้าสู่ระบบด้วย Google' using errcode = '42501';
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
  insert into public.polls (question, created_by, created_by_name)
    values (btrim(question), uid, left(coalesce(nullif(btrim(display_name), ''), 'สมาชิก'), 40))
    returning id into new_id;
  for i in 1 .. array_length(cleaned, 1) loop
    insert into public.poll_options (poll_id, label, position) values (new_id, cleaned[i], i);
  end loop;
  return new_id;
end
$$;

revoke all on function public.poll_results() from public, anon, authenticated, service_role;
revoke all on function public.create_poll(text, text[], text) from public, anon, authenticated, service_role;
grant execute on function public.poll_results() to anon, authenticated;
grant execute on function public.create_poll(text, text[], text) to authenticated;

-- ---------------------------------------------------------------------------
-- Visitor counts for the site owner. One row per browser per day (Bangkok time), keyed by
-- the random id the site keeps in localStorage; no IP address or personal data is stored.
-- Read them in the Supabase dashboard: Table Editor → daily_visits / site_totals.
-- Nobody can read these through the public API. Anyone can call record_visit(), so the
-- numbers are a rough guide, not an audited count.

create table if not exists public.site_visits (
  day date not null default ((now() at time zone 'Asia/Bangkok')::date),
  visitor_id uuid not null,
  first_seen timestamptz not null default now(),
  primary key (day, visitor_id)
);

alter table public.site_visits enable row level security;
revoke all on public.site_visits from public, anon, authenticated;

create or replace function public.record_visit(visitor uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.site_visits (visitor_id) values (visitor) on conflict do nothing
$$;

revoke all on function public.record_visit(uuid) from public, anon, authenticated, service_role;
grant execute on function public.record_visit(uuid) to anon, authenticated;

create or replace view public.daily_visits with (security_invoker = true) as
  select day, count(*) as visitors
  from public.site_visits
  group by day
  order by day desc;

create or replace view public.site_totals with (security_invoker = true) as
  select
    (select count(distinct visitor_id) from public.site_visits) as unique_visitors,
    (select count(*) from public.site_visits where day = (now() at time zone 'Asia/Bangkok')::date) as visitors_today,
    (select count(*) from auth.users where not is_anonymous) as members;

revoke all on public.daily_visits, public.site_totals from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Story read-through counts shown on the news cards: one count per browser per story per day
-- (Bangkok time) when a reader opens the original article. Same random visitor id as site_visits;
-- anyone can call record_story_click(), so the numbers are a rough guide, not an audited count.

create table if not exists public.story_clicks (
  story_url text not null check (story_url ~ '^https?://' and char_length(story_url) <= 600),
  day date not null default ((now() at time zone 'Asia/Bangkok')::date),
  visitor_id uuid not null,
  primary key (story_url, day, visitor_id)
);

alter table public.story_clicks enable row level security;
revoke all on public.story_clicks from public, anon, authenticated;

-- true when this call added to the count (false for a repeat today or a malformed link)
create or replace function public.record_story_click(story text, visitor uuid)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with added as (
    insert into public.story_clicks (story_url, visitor_id)
    select story, visitor where story ~ '^https?://' and char_length(story) <= 600
    on conflict do nothing
    returning 1
  )
  select exists (select 1 from added)
$$;

create or replace function public.story_views(stories text[])
returns table (story_url text, views bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select c.story_url, count(*) from public.story_clicks c
  where c.story_url = any (stories[1:500])
  group by c.story_url
$$;

revoke all on function public.record_story_click(text, uuid) from public, anon, authenticated, service_role;
revoke all on function public.story_views(text[]) from public, anon, authenticated, service_role;
grant execute on function public.record_story_click(text, uuid) to anon, authenticated;
grant execute on function public.story_views(text[]) to anon, authenticated;

-- Community poll ("what should the state do about water"): fixed questions defined in
-- src/components/CommunityPoll.tsx. One vote per signed-in account per question.
-- Everyone sees totals through community_results(); who voted for what stays private.

create table if not exists public.community_votes (
  question_id text not null check (question_id ~ '^[a-z][a-z-]{0,39}$'),
  option_id text not null check (option_id in ('a', 'b', 'c', 'd')),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (question_id, user_id)
);

alter table public.community_votes enable row level security;

drop policy if exists "own community votes readable" on public.community_votes;
create policy "own community votes readable" on public.community_votes for select to authenticated using (user_id = auth.uid());

drop policy if exists "community vote once" on public.community_votes;
create policy "community vote once" on public.community_votes for insert to authenticated with check (user_id = auth.uid() and public.is_google_user());

revoke all on public.community_votes from public, anon, authenticated;
grant select (question_id, option_id, user_id) on public.community_votes to authenticated;
grant insert (question_id, option_id) on public.community_votes to authenticated;

create or replace function public.community_results()
returns table (question_id text, option_id text, votes bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select v.question_id, v.option_id, count(*)
  from public.community_votes v
  group by v.question_id, v.option_id
$$;

revoke all on function public.community_results() from public, anon, authenticated, service_role;
grant execute on function public.community_results() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Contact form (ABOUT menu: ads / general / complaint). Anyone can send a message;
-- nobody can read messages through the public API. Read them in the dashboard:
-- Table Editor → contact_messages.

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  topic text not null check (topic in ('ads', 'general', 'complaint')),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  contact text not null check (char_length(btrim(contact)) between 3 and 120),
  message text not null check (char_length(btrim(message)) between 5 and 2000),
  user_id uuid default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.contact_messages enable row level security;

drop policy if exists "anyone can send a contact message" on public.contact_messages;
create policy "anyone can send a contact message" on public.contact_messages for insert to anon, authenticated with check (true);

revoke all on public.contact_messages from public, anon, authenticated;
grant insert (topic, name, contact, message) on public.contact_messages to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Added 2026-12-13 (supabase/migrations/2026-12-13-profiles-water-polls.sql)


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

-- ---------------------------------------------------------------------------
-- Added 2026-12-13 (supabase/migrations/2026-12-13-security-names-contact.sql)

-- ---------------------------------------------------------------------------
-- 1. A member without a name from sign-up or Google is shown as "สมาชิก", never as the part of their
--    email before @ (profiles and poll creators are public).

create or replace function public.profile_fields(meta jsonb, email text)
returns table (display_name text, avatar_url text)
language sql
immutable
set search_path = ''
as $$
  select
    left(coalesce(nullif(btrim(coalesce(meta ->> 'display_name', meta ->> 'full_name', meta ->> 'name')), ''), 'สมาชิก'), 40),
    case when coalesce(meta ->> 'avatar_url', meta ->> 'picture') ~ '^https://' then left(coalesce(meta ->> 'avatar_url', meta ->> 'picture'), 500) end
$$;
revoke all on function public.profile_fields(jsonb, text) from public, anon, authenticated, service_role;

-- profiles already named after their email
update public.profiles pr set display_name = 'สมาชิก'
  from auth.users u
  where u.id = pr.user_id
    and pr.display_name = left(split_part(coalesce(u.email, ''), '@', 1), 40)
    and nullif(btrim(coalesce(u.raw_user_meta_data ->> 'display_name', u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name')), '') is null;

-- ---------------------------------------------------------------------------
-- 2. The creator name on a poll comes from the creator's profile, not from what the browser sends
--    (display_name is kept in the signature so the current site keeps working, but ignored).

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
  creator_name text;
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
  select pr.display_name into creator_name from public.profiles pr where pr.user_id = uid;
  insert into public.polls (question, created_by, created_by_name, created_by_handle)
    values (btrim(question), uid, coalesce(creator_name, 'สมาชิก'), creator_handle)
    returning id into new_id;
  for i in 1 .. array_length(cleaned, 1) loop
    insert into public.poll_options (poll_id, label, position) values (new_id, cleaned[i], i);
  end loop;
  return new_id;
end
$$;
revoke all on function public.create_poll(text, text[], text) from public, anon, authenticated, service_role;
grant execute on function public.create_poll(text, text[], text) to authenticated;

-- polls already posted show their creator's profile name
update public.polls p set created_by_name = pr.display_name
  from public.profiles pr
  where pr.user_id = p.created_by and p.created_by_name is distinct from pr.display_name;

-- ---------------------------------------------------------------------------
-- 3. Contact form: at most 5 messages an hour from one signed-in member, and 20 in any 10 minutes
--    overall, so a script can't flood the inbox. The site shows its usual "try again later" message.

create or replace function public.limit_contact_messages()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.user_id is not null
     and (select count(*) from public.contact_messages where user_id = new.user_id and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'ส่งข้อความได้ไม่เกิน 5 ครั้งต่อชั่วโมง' using errcode = '54000';
  end if;
  if (select count(*) from public.contact_messages where created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'มีข้อความเข้ามามาก ลองใหม่อีกครั้งในอีกสักครู่' using errcode = '54000';
  end if;
  return new;
end
$$;
revoke all on function public.limit_contact_messages() from public, anon, authenticated, service_role;

drop trigger if exists limit_contact_messages on public.contact_messages;
create trigger limit_contact_messages before insert on public.contact_messages
  for each row execute function public.limit_contact_messages();
