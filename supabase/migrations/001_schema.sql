-- ════════════════════════════════════════════════════════════════
-- Triveni Wellness · 001 · Tables, helper functions, booking logic
-- Run in Supabase → SQL Editor (in order: 001, 002, 003).
-- All times are stored as timestamptz; clinic slots are defined in IST.
-- ════════════════════════════════════════════════════════════════

-- ── Profiles (one per auth user) ──
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  full_name   text not null default '',
  phone       text not null default '' check (phone = '' or phone ~ '^[6-9][0-9]{9}$'),
  role        text not null default 'client' check (role in ('client','staff','admin')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ── Catalogue & availability ──
create table if not exists public.services (
  id            text primary key,
  pillar        text not null check (pillar in ('mind','body','aesthetic','general')),
  name          text not null check (length(name) between 2 and 120),
  meta          text not null default '',
  duration_min  int  not null default 45 check (duration_min between 10 and 240),
  price_inr     int  not null default 0 check (price_inr >= 0),
  active        boolean not null default true,
  sort          int not null default 50,
  created_at    timestamptz not null default now()
);

create table if not exists public.availability_rules (
  id         uuid primary key default gen_random_uuid(),
  weekday    smallint not null check (weekday between 0 and 6),   -- 0 = Sunday
  slot_time  time not null,                                         -- IST wall-clock time
  capacity   int not null default 2 check (capacity between 0 and 50),
  active     boolean not null default true,
  unique (weekday, slot_time)
);

create table if not exists public.blocked_dates (
  blocked_on  date primary key,
  reason      text not null default ''
);

-- ── Bookings ──
create table if not exists public.bookings (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid references public.profiles(id) on delete set null,   -- null = guest / booked by staff
  service_id    text not null references public.services(id),
  service_name  text not null,
  starts_at     timestamptz not null,
  mode          text not null default 'In-clinic' check (mode in ('In-clinic','Video call')),
  status        text not null default 'booked' check (status in ('booked','completed','cancelled','no_show')),
  name          text not null check (length(name) between 2 and 120),
  phone         text not null check (phone ~ '^[6-9][0-9]{9}$'),
  note          text not null default '' check (length(note) <= 500),
  created_by    uuid,
  cancelled_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists bookings_starts_at_idx on public.bookings (starts_at) where status = 'booked';
create index if not exists bookings_user_idx on public.bookings (user_id);

-- ── Membership & payments ──
create table if not exists public.memberships (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.profiles(id) on delete cascade,
  plan          text not null check (plan in ('monthly','annual')),
  status        text not null default 'pending' check (status in ('pending','active','expired','cancelled')),
  started_at    date,
  renews_at     date,
  provider      text not null default 'request',      -- request | manual | razorpay
  provider_ref  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index if not exists memberships_one_open_per_user on public.memberships (user_id) where status in ('pending','active');

create table if not exists public.payments (
  id                    uuid primary key default gen_random_uuid(),
  user_id               uuid references public.profiles(id) on delete set null,
  membership_id         uuid references public.memberships(id) on delete set null,
  plan                  text not null,
  amount_paise          int not null,
  currency              text not null default 'INR',
  razorpay_order_id     text unique,
  razorpay_payment_id   text unique,
  status                text not null default 'created' check (status in ('created','paid','failed')),
  raw                   jsonb,
  created_at            timestamptz not null default now()
);

-- ── Progress tracking ──
create table if not exists public.progress_entries (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  entry_date   date not null,
  weight_kg    numeric(5,1) check (weight_kg between 20 and 300),
  sleep_hours  numeric(4,1) check (sleep_hours between 0 and 24),
  water_l      numeric(4,2) check (water_l between 0 and 10),
  mood         smallint check (mood between 1 and 5),
  energy       smallint check (energy between 1 and 5),
  stress       smallint check (stress between 1 and 5),
  note         text not null default '' check (length(note) <= 500),
  created_at   timestamptz not null default now(),
  unique (user_id, entry_date)
);

-- ════════════════ Helper functions ════════════════
create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('staff','admin'));
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin');
$$;

create or replace function public.touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

drop trigger if exists t_profiles_touch on public.profiles;
create trigger t_profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
drop trigger if exists t_bookings_touch on public.bookings;
create trigger t_bookings_touch before update on public.bookings for each row execute function public.touch_updated_at();
drop trigger if exists t_memberships_touch on public.memberships;
create trigger t_memberships_touch before update on public.memberships for each row execute function public.touch_updated_at();

-- Create a profile whenever someone signs up (email or Google)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_phone text := regexp_replace(coalesce(new.raw_user_meta_data->>'phone', ''), '\D', '', 'g');
begin
  if v_phone ~ '^91[6-9][0-9]{9}$' then v_phone := substr(v_phone, 3); end if;
  if v_phone !~ '^[6-9][0-9]{9}$' then v_phone := ''; end if;
  insert into public.profiles (id, email, full_name, phone)
  values (new.id, new.email,
          left(coalesce(nullif(new.raw_user_meta_data->>'full_name', ''), new.raw_user_meta_data->>'name', split_part(new.email, '@', 1)), 120),
          v_phone)
  on conflict (id) do nothing;
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- Only admins may change roles (belt and braces on top of column grants)
create or replace function public.guard_profile_role() returns trigger language plpgsql as $$
begin
  if new.role is distinct from old.role and not public.is_admin() and current_user not in ('postgres','service_role','supabase_admin') then
    raise exception 'Only admins can change roles.';
  end if;
  return new;
end $$;
drop trigger if exists t_profiles_role on public.profiles;
create trigger t_profiles_role before update on public.profiles for each row execute function public.guard_profile_role();

-- ════════════════ Booking logic (single source of truth) ════════════════
-- Change cancel_cutoff here AND CANCEL_CUTOFF_HOURS in assets/js/config.js
create or replace function public.cancel_cutoff() returns interval language sql immutable as $$ select interval '3 hours' $$;

-- Validates a slot and locks it. Raises a friendly error if not bookable.
create or replace function public._check_slot(p_service text, p_starts_at timestamptz, p_ignore uuid default null)
returns public.services language plpgsql security definer set search_path = public as $$
declare
  v_svc public.services;
  v_local timestamp := p_starts_at at time zone 'Asia/Kolkata';
  v_cap int;
  v_used int;
begin
  select * into v_svc from public.services where id = p_service and active;
  if not found then raise exception 'That service is not available.'; end if;
  if p_starts_at <= now() then raise exception 'Please choose a future time.'; end if;
  if p_starts_at > now() + interval '120 days' then raise exception 'Please choose a date within the next 4 months.'; end if;
  if exists (select 1 from public.blocked_dates where blocked_on = v_local::date) then raise exception 'The clinic is closed on that day.'; end if;
  select capacity into v_cap from public.availability_rules
   where active and weekday = extract(dow from v_local)::int and slot_time = v_local::time;
  if v_cap is null then raise exception 'That time is not an available slot.'; end if;
  perform pg_advisory_xact_lock(hashtext('triveni-slot:' || p_starts_at::text));
  select count(*) into v_used from public.bookings
   where starts_at = p_starts_at and status = 'booked' and (p_ignore is null or id <> p_ignore);
  if v_used >= v_cap then raise exception 'Sorry, that slot was just taken. Please pick another time.'; end if;
  return v_svc;
end $$;

create or replace function public.create_booking(
  p_service text, p_starts_at timestamptz, p_mode text, p_name text, p_phone text,
  p_note text default '', p_as_guest boolean default false)
returns public.bookings language plpgsql security definer set search_path = public as $$
declare v_svc public.services; v_row public.bookings; v_staff boolean := public.is_staff();
begin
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

-- Public availability: only counts, never who booked
create or replace function public.get_slot_counts(p_from date, p_to date)
returns table (starts_at timestamptz, n int) language sql stable security definer set search_path = public as $$
  select b.starts_at, count(*)::int
    from public.bookings b
   where b.status = 'booked'
     and b.starts_at >= (p_from::timestamp at time zone 'Asia/Kolkata')
     and b.starts_at <  ((least(p_to, p_from + 62) + 1)::timestamp at time zone 'Asia/Kolkata')
   group by b.starts_at;
$$;

-- Client asks to join (used until Razorpay is live; staff activate it after payment)
create or replace function public.request_membership(p_plan text)
returns public.memberships language plpgsql security definer set search_path = public as $$
declare v_row public.memberships;
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if p_plan not in ('monthly','annual') then raise exception 'Unknown plan.'; end if;
  begin
    insert into public.memberships (user_id, plan, status, provider) values (auth.uid(), p_plan, 'pending', 'request') returning * into v_row;
  exception when unique_violation then
    raise exception 'You already have an active or pending membership.';
  end;
  return v_row;
end $$;

create or replace function public.set_role(p_user uuid, p_role text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only admins can change roles.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own role.'; end if;
  if p_role not in ('client','staff','admin') then raise exception 'Unknown role.'; end if;
  update public.profiles set role = p_role where id = p_user;
end $$;

-- Daily housekeeping: expire lapsed memberships (7-day grace). Schedule with pg_cron, see docs/SETUP.md.
create or replace function public.expire_memberships() returns int
language sql security definer set search_path = public as $$
  with x as (update public.memberships set status = 'expired'
             where status = 'active' and renews_at is not null and renews_at < current_date - 7 returning 1)
  select count(*)::int from x;
$$;
