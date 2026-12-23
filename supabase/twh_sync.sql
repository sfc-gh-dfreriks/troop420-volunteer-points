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
