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
  with check (is_admin() and (status <> 'approved' or lower(trim(adult_name)) is distinct from my_adult_name()));

drop policy if exists entries_admin_update on entries;
create policy entries_admin_update on entries for update to authenticated
  using (is_admin())
  with check (is_admin() and (status <> 'approved' or lower(trim(adult_name)) is distinct from my_adult_name()));

select 'SCOUT LINKS READY' as status;
