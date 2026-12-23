-- MIGRATION - 2026 points list ("Troop 420 Points & Routes" sheet): target 200, first-year families 100.
-- Adds the committee's first-year flag per family. join_quarter is kept but no longer used. Safe to re-run.

alter table families add column if not exists first_year boolean not null default false;

select 'POINTS 2026 READY' as status;
