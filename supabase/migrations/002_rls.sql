-- ════════════════════════════════════════════════════════════════
-- Triveni Wellness · 002 · Row Level Security & permissions
-- Clients see only their own rows. Staff/admin see everything.
-- Bookings and membership requests are created only through the
-- functions in 001 (which enforce capacity, cut-offs and validation).
-- ════════════════════════════════════════════════════════════════

alter table public.profiles           enable row level security;
alter table public.services           enable row level security;
alter table public.availability_rules enable row level security;
alter table public.blocked_dates      enable row level security;
alter table public.bookings           enable row level security;
alter table public.memberships        enable row level security;
alter table public.payments           enable row level security;
alter table public.progress_entries   enable row level security;

-- ── Table privileges (tightened on top of Supabase defaults) ──
revoke all on public.profiles, public.bookings, public.memberships, public.payments, public.progress_entries from anon;
revoke insert, update, delete on public.services, public.availability_rules, public.blocked_dates from anon;
grant select on public.services, public.availability_rules, public.blocked_dates to anon, authenticated;

revoke insert, update, delete on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (full_name, phone) on public.profiles to authenticated;          -- role is NOT updatable directly

revoke insert, delete on public.bookings from authenticated;                    -- create/cancel via functions only
grant select, update (status, note, mode) on public.bookings to authenticated;  -- staff-only by policy below

revoke insert, delete on public.memberships from authenticated;
grant select, update (status, started_at, renews_at, plan, provider) on public.memberships to authenticated;

revoke insert, update, delete on public.payments from authenticated;
grant select on public.payments to authenticated;

grant select, insert, update, delete on public.progress_entries to authenticated;
grant insert, update, delete on public.services, public.availability_rules, public.blocked_dates to authenticated; -- staff-only by policy

-- ── Policies ──
drop policy if exists "profiles: read own or staff"   on public.profiles;
drop policy if exists "profiles: update own or staff" on public.profiles;
create policy "profiles: read own or staff"   on public.profiles for select to authenticated using (id = auth.uid() or public.is_staff());
create policy "profiles: update own or staff" on public.profiles for update to authenticated using (id = auth.uid() or public.is_staff()) with check (id = auth.uid() or public.is_staff());

drop policy if exists "services: public read" on public.services;
drop policy if exists "services: staff write" on public.services;
create policy "services: public read" on public.services for select to anon, authenticated using (active or public.is_staff());
create policy "services: staff write" on public.services for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "rules: public read" on public.availability_rules;
drop policy if exists "rules: staff write" on public.availability_rules;
create policy "rules: public read" on public.availability_rules for select to anon, authenticated using (true);
create policy "rules: staff write" on public.availability_rules for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "blocked: public read" on public.blocked_dates;
drop policy if exists "blocked: staff write" on public.blocked_dates;
create policy "blocked: public read" on public.blocked_dates for select to anon, authenticated using (true);
create policy "blocked: staff write" on public.blocked_dates for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "bookings: read own or staff" on public.bookings;
drop policy if exists "bookings: staff update"      on public.bookings;
create policy "bookings: read own or staff" on public.bookings for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy "bookings: staff update"      on public.bookings for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "memberships: read own or staff" on public.memberships;
drop policy if exists "memberships: staff update"      on public.memberships;
create policy "memberships: read own or staff" on public.memberships for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy "memberships: staff update"      on public.memberships for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists "payments: read own or staff" on public.payments;
create policy "payments: read own or staff" on public.payments for select to authenticated using (user_id = auth.uid() or public.is_staff());

drop policy if exists "progress: read own or staff" on public.progress_entries;
drop policy if exists "progress: write own"         on public.progress_entries;
drop policy if exists "progress: update own"        on public.progress_entries;
drop policy if exists "progress: delete own"        on public.progress_entries;
create policy "progress: read own or staff" on public.progress_entries for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy "progress: write own"         on public.progress_entries for insert to authenticated with check (user_id = auth.uid());
create policy "progress: update own"        on public.progress_entries for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "progress: delete own"        on public.progress_entries for delete to authenticated using (user_id = auth.uid());

-- ── Function privileges ──
revoke execute on function public._check_slot(text, timestamptz, uuid) from public, anon, authenticated;
revoke execute on function public.expire_memberships() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.create_booking(text, timestamptz, text, text, text, text, boolean) from public;
revoke execute on function public.cancel_booking(uuid) from public;
revoke execute on function public.reschedule_booking(uuid, timestamptz) from public;
revoke execute on function public.get_slot_counts(date, date) from public;
revoke execute on function public.request_membership(text) from public;
revoke execute on function public.set_role(uuid, text) from public;

grant execute on function public.is_staff(), public.is_admin(), public.cancel_cutoff() to anon, authenticated;
grant execute on function public.get_slot_counts(date, date) to anon, authenticated;
grant execute on function public.create_booking(text, timestamptz, text, text, text, text, boolean) to anon, authenticated;  -- guests can book
grant execute on function public.cancel_booking(uuid), public.reschedule_booking(uuid, timestamptz), public.request_membership(text), public.set_role(uuid, text) to authenticated;
