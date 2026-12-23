-- CUTOVER - committee logins for the admins. Paste the whole file into Supabase -> SQL Editor -> Run.
-- BEFORE running:
--   Authentication -> Users -> Add user -> each admin's email and a password, tick "Auto Confirm User".
--   Authentication -> Providers -> Email -> turn off "Allow new users to sign up".
-- Emails and passwords are entered there only - none are in this file or the (public) repo.

-- 1. Test mode off: anonymous visitors can no longer edit or read private data.
do $$ declare t text; begin
  foreach t in array array['families','adults','settings','entries'] loop
    execute format('drop policy if exists %1$s_test_anon on %1$s', t);
  end loop; end $$;
revoke insert, update, delete on families, adults, settings from anon;
revoke select, update, delete on entries from anon;   -- anon keeps INSERT for public claims (entries_claim policy)

-- 2. Every user under Authentication -> Users becomes an admin (the committee: up to 5 people).
--    Their roster names are set right after this script (see the setup guide); until then the name is
--    the part of the email before the @. Stops if there are no users or an unexpected number.
do $$ begin
  if (select count(*) from auth.users) not between 1 and 5 then
    raise exception 'Expected 1-5 users under Authentication -> Users (the admins); found %', (select count(*) from auth.users);
  end if;
end $$;
delete from admins where email = 'committee@troop420bothell.org';
insert into admins (email, adult_name, is_chair)
  select email, split_part(email, '@', 1), false from auth.users
  on conflict (email) do nothing;

-- ===== scout_links.sql =====
-- MIGRATION - Scout <-> adult links (admin-only) and tighter claim/approval rules.
-- For a project already set up with schema.sql. Run AFTER test_mode_off.sql and after every
-- committee member has an admins row (adult_name becomes required). Safe to re-run.
-- Holds youth names: admin-only, never published, never added to test_mode_on.sql.

do $$ begin
  if exists (select 1 from admins where adult_name is null or trim(adult_name) = '') then
    raise exception 'Set adult_name on every admins row first';
  end if;
  if exists (select 1 from pg_policies where policyname like '%\_test\_anon') then
    raise exception 'Test mode is still on - run test_mode_off.sql first';
  end if;
end $$;

alter table admins alter column adult_name set not null;

create table if not exists scout_links (
  year int not null, scout_name text not null, adult_name text not null,
  source text not null default 'twh' check (source in ('twh','admin')),
  primary key (year, scout_name, adult_name)
);
alter table scout_links enable row level security;
drop policy if exists scout_links_admin on scout_links;
create policy scout_links_admin on scout_links for all to authenticated using (is_admin()) with check (is_admin());
revoke all on scout_links from anon;

create or replace function my_adult_name() returns text
language sql stable security definer set search_path = public as $$
  select lower(trim(adult_name)) from admins where lower(email) = lower(auth.jwt() ->> 'email')
$$;

drop policy if exists entries_claim on entries;
create policy entries_claim on entries for insert to anon, authenticated
  with check (status = 'pending' and source = 'claim' and reviewed_by is null and reviewed_at is null
              and review_note is null and (notes is null or notes not like 'twh:%'));

drop policy if exists entries_admin_insert on entries;
create policy entries_admin_insert on entries for insert to authenticated
  with check (is_admin());

drop policy if exists entries_admin_update on entries;
create policy entries_admin_update on entries for update to authenticated
  using (is_admin())
  with check (is_admin());

select 'SCOUT LINKS READY' as status;

-- ===== twh_sync.sql =====
-- MIGRATION - TroopWebHost sync: youth, activities, attendance, active flags, sync log.
-- Run AFTER scout_links.sql (test mode off, admins set up). Safe to re-run.
-- youth / attendance hold youth names: admin-only, never published, never added to test_mode_on.sql.

do $$ begin
  if exists (select 1 from pg_policies where policyname like '%\_test\_anon') then
    raise exception 'Test mode is still on - run test_mode_off.sql first';
  end if;
end $$;

-- Adults: who is still in TroopWebHost. Inactive adults keep their points lines.
alter table adults add column if not exists active boolean not null default true;
alter table adults add column if not exists last_seen timestamptz;

-- Family / Adults / Youth: each Scout belongs to one family.
create table if not exists youth (
  year int not null, name text not null, family_name text not null,
  active boolean not null default true, last_seen timestamptz,
  primary key (year, name)
);

create table if not exists activities (
  id text primary key,                 -- '<date>|<event name>' from TroopWebHost, stable across syncs
  year int not null, date date not null, name text not null, type text,
  leaders text[] default '{}', location text, end_date date, shifts int default 1, last_seen timestamptz
);
create index if not exists activities_year on activities(year, date);

create table if not exists attendance (
  activity_id text not null references activities(id) on delete cascade,
  person_name text not null, is_adult boolean not null,
  nights numeric, hours numeric,
  roles text[] default '{}',                 -- 'leader' (adult in charge / event lead), 'driver'
  status text not null default 'attended' check (status in ('attended','planned')),   -- planned = signed up, not yet held
  primary key (activity_id, person_name)
);

create table if not exists sync_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null, finished_at timestamptz default now(),
  by_email text default (auth.jwt() ->> 'email'), status text not null, counts jsonb default '{}'
);

do $$ declare t text; begin
  foreach t in array array['youth','activities','attendance','sync_runs'] loop
    execute format('alter table %1$s enable row level security', t);
    execute format('drop policy if exists %1$s_admin on %1$s', t);
    execute format('create policy %1$s_admin on %1$s for all to authenticated using (is_admin()) with check (is_admin())', t);
    execute format('revoke all on %1$s from anon', t);
  end loop; end $$;

-- Projects that ran an earlier version of this file:
alter table activities add column if not exists location text;
alter table activities add column if not exists end_date date;
alter table activities add column if not exists shifts int default 1;
alter table attendance add column if not exists roles text[] default '{}';
alter table attendance add column if not exists status text not null default 'attended';

select 'TWH SYNC READY' as status;

-- ===== points_2026.sql =====
-- MIGRATION - 2026 points list ("Troop 420 Points & Routes" sheet): target 200, first-year families 100.
-- Adds the committee's first-year flag per family. join_quarter is kept but no longer used. Safe to re-run.

alter table families add column if not exists first_year boolean not null default false;

select 'POINTS 2026 READY' as status;

select 'CUTOVER DONE' as status;
