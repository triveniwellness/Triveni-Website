-- ════════════════════════════════════════════════════════════════
-- Triveni Wellness · 004 · Security hardening (run after 001–003)
--   • Rate limits on booking, cancel/reschedule and membership requests
--     (per IP for guests, per account for signed-in users; staff exempt)
--   • Sanity limits on progress check-ins
--   • Format check on service ids
-- Safe to re-run.
-- ════════════════════════════════════════════════════════════════

-- ── Rate-limit counters (never readable or writable by the website) ──
create table if not exists public.rate_limits (
  key           text not null,
  window_start  timestamptz not null,
  hits          int not null default 0,
  primary key (key, window_start)
);
alter table public.rate_limits enable row level security;   -- no policies = no access via the API
revoke all on public.rate_limits from anon, authenticated;

-- Caller's IP as seen by Supabase's API gateway (first address in X-Forwarded-For)
create or replace function public.client_ip() returns text
language sql stable as $$
  select coalesce(nullif(trim(split_part(current_setting('request.headers', true)::json->>'x-forwarded-for', ',', 1)), ''), 'unknown');
$$;

-- Count one hit for a key in a fixed time window; raise when over the limit
create or replace function public._hit(p_key text, p_max int, p_window interval)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_secs  double precision := extract(epoch from p_window);
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / v_secs) * v_secs);
  v_hits  int;
begin
  insert into public.rate_limits (key, window_start, hits) values (left(p_key, 200), v_start, 1)
  on conflict (key, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  if random() < 0.02 then delete from public.rate_limits where window_start < now() - interval '2 days'; end if;
  if v_hits > p_max then
    raise exception 'Too many attempts. Please wait a while and try again, or call us.' using errcode = 'P0429';
  end if;
end $$;

-- ── Booking functions, now rate-limited (same rules as 001 otherwise) ──
create or replace function public.create_booking(
  p_service text, p_starts_at timestamptz, p_mode text, p_name text, p_phone text,
  p_note text default '', p_as_guest boolean default false)
returns public.bookings language plpgsql security definer set search_path = public as $$
declare v_svc public.services; v_row public.bookings; v_staff boolean := public.is_staff();
begin
  if not v_staff then
    perform public._hit('book:ip:' || public.client_ip(), 20, interval '1 hour');
    if auth.uid() is not null then perform public._hit('book:user:' || auth.uid(), 15, interval '1 hour'); end if;
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Please enter your name.'; end if;
  if coalesce(p_phone, '') !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit mobile number.'; end if;
  if p_mode not in ('In-clinic','Video call') then raise exception 'Choose in-clinic or video call.'; end if;
  if p_as_guest and not v_staff then raise exception 'Staff access only.'; end if;
  if not v_staff and (select count(*) from public.bookings where phone = p_phone and status = 'booked' and starts_at > now()) >= 5 then
    raise exception 'This number already has 5 upcoming sessions. Please call us to book more.';
  end if;
  v_svc := public._check_slot(p_service, p_starts_at);
  insert into public.bookings (user_id, service_id, service_name, starts_at, mode, name, phone, note, created_by)
  values (case when p_as_guest then null else auth.uid() end, v_svc.id, v_svc.name, p_starts_at, p_mode,
          trim(p_name), p_phone, left(coalesce(p_note, ''), 500), auth.uid())
  returning * into v_row;
  return v_row;
end $$;

create or replace function public.cancel_booking(p_id uuid)
returns public.bookings language plpgsql security definer set search_path = public as $$
declare v_row public.bookings; v_staff boolean := public.is_staff();
begin
  if not v_staff then perform public._hit('change:user:' || coalesce(auth.uid()::text, public.client_ip()), 30, interval '1 hour'); end if;
  select * into v_row from public.bookings where id = p_id for update;
  if not found or (v_row.user_id is distinct from auth.uid() and not v_staff) then raise exception 'Booking not found.'; end if;
  if v_row.status <> 'booked' then raise exception 'This booking can no longer be changed.'; end if;
  if not v_staff and v_row.starts_at - now() < public.cancel_cutoff() then
    raise exception 'Bookings can be changed up to % hours before. Please call us.', extract(hour from public.cancel_cutoff());
  end if;
  update public.bookings set status = 'cancelled', cancelled_at = now() where id = p_id returning * into v_row;
  return v_row;
end $$;

create or replace function public.reschedule_booking(p_id uuid, p_starts_at timestamptz)
returns public.bookings language plpgsql security definer set search_path = public as $$
declare v_row public.bookings; v_staff boolean := public.is_staff();
begin
  if not v_staff then perform public._hit('change:user:' || coalesce(auth.uid()::text, public.client_ip()), 30, interval '1 hour'); end if;
  select * into v_row from public.bookings where id = p_id for update;
  if not found or (v_row.user_id is distinct from auth.uid() and not v_staff) then raise exception 'Booking not found.'; end if;
  if v_row.status <> 'booked' then raise exception 'This booking can no longer be changed.'; end if;
  if not v_staff and v_row.starts_at - now() < public.cancel_cutoff() then
    raise exception 'Bookings can be changed up to % hours before. Please call us.', extract(hour from public.cancel_cutoff());
  end if;
  perform public._check_slot(v_row.service_id, p_starts_at, p_id);
  update public.bookings set starts_at = p_starts_at where id = p_id returning * into v_row;
  return v_row;
end $$;

create or replace function public.request_membership(p_plan text)
returns public.memberships language plpgsql security definer set search_path = public as $$
declare v_row public.memberships;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  perform public._hit('member:user:' || auth.uid(), 5, interval '1 day');
  if p_plan not in ('monthly','annual') then raise exception 'Unknown plan.'; end if;
  begin
    insert into public.memberships (user_id, plan, status, provider) values (auth.uid(), p_plan, 'pending', 'request') returning * into v_row;
  exception when unique_violation then
    raise exception 'You already have an active or pending membership.';
  end;
  return v_row;
end $$;

-- ── Progress check-ins: realistic dates only, bounded history per person ──
create or replace function public.guard_progress() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.entry_date > current_date + 1 or new.entry_date < current_date - 730 then
    raise exception 'Check-in date must be within the last 2 years.';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.progress_entries where user_id = new.user_id) >= 1000 then
    raise exception 'Check-in limit reached. Please contact the clinic.';
  end if;
  return new;
end $$;
drop trigger if exists t_progress_guard on public.progress_entries;
create trigger t_progress_guard before insert or update on public.progress_entries for each row execute function public.guard_progress();

-- ── Service ids: lowercase letters, digits and dashes only ──
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'services_id_format') then
    alter table public.services add constraint services_id_format check (id ~ '^[a-z0-9-]{2,60}$');
  end if;
end $$;

-- ── Permissions for the new functions ──
revoke execute on function public._hit(text, int, interval) from public, anon, authenticated;
revoke execute on function public.client_ip() from public, anon, authenticated;
revoke execute on function public.guard_progress() from public, anon, authenticated;
revoke execute on function public.create_booking(text, timestamptz, text, text, text, text, boolean) from public;
revoke execute on function public.cancel_booking(uuid) from public;
revoke execute on function public.reschedule_booking(uuid, timestamptz) from public;
revoke execute on function public.request_membership(text) from public;
grant execute on function public.create_booking(text, timestamptz, text, text, text, text, boolean) to anon, authenticated;
grant execute on function public.cancel_booking(uuid), public.reschedule_booking(uuid, timestamptz), public.request_membership(text) to authenticated;