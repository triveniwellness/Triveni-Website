-- ════════════════════════════════════════════════════════════════
-- Triveni Wellness · 005 · Require 2-step login (MFA) for staff powers
-- RUN THIS ONLY AFTER every staff/admin account has set up its
-- authenticator app in /admin/ and signed in with a 6-digit code.
-- From then on, staff powers work only in sessions verified with MFA,
-- even if someone steals a staff password.
--
-- To undo (e.g. a staff member lost their phone), re-run the
-- is_staff / is_admin definitions from 001_schema.sql.
-- ════════════════════════════════════════════════════════════════
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('staff','admin'))
     and coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2';
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin')
     and coalesce(auth.jwt()->>'aal', 'aal1') = 'aal2';
$$;