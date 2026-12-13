-- WAREE information: public names and contact-form limits (2026-12-13, from the security review)
-- Run once in Supabase: Dashboard → SQL Editor → New query → paste → Run. Safe to run again.
-- Also folded into supabase/schema.sql for fresh projects.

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
