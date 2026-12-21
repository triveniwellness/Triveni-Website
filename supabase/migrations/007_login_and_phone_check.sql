-- 007: Sign-in required to book, plus a one-time phone check (switched OFF for now)
--
-- 1. Every booking needs a signed-in user. Guests can still browse the app, but
--    create_booking now refuses calls without a login (and anon can no longer call it).
-- 2. Phone check: when switched on, a client's FIRST booking needs a mobile number
--    confirmed by SMS code (Supabase Phone auth). After that it is never asked again.
--    It stays OFF until an SMS provider is set up. To switch it on later:
--      update public.app_settings set value = 'true' where key = 'require_phone_otp';

create table if not exists public.app_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.app_settings enable row level security;
-- No policies: clients cannot read or change settings. Only the functions below
-- (security definer) and the SQL editor use this table.
revoke all on public.app_settings from anon, authenticated;

insert into public.app_settings (key, value)
values ('require_phone_otp', 'false')
on conflict (key) do nothing;

create or replace function public.setting_on(p_key text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select value = 'true'::jsonb from public.app_settings where key = p_key), false)
$$;
revoke execute on function public.setting_on(text) from public, anon, authenticated;

create or replace function public.create_booking(
  p_service text, p_starts_at timestamptz, p_mode text, p_name text, p_phone text,
  p_note text default '', p_as_guest boolean default false)
returns public.bookings language plpgsql security definer set search_path = public as $$
declare
  v_svc public.services; v_row public.bookings; v_staff boolean := public.is_staff();
  v_auth_phone text; v_confirmed timestamptz;
begin
  -- 1. Sign-in required
  if auth.uid() is null then
    raise exception 'LOGIN_REQUIRED: Please sign in to book a session.';
  end if;

  if not v_staff then
    perform public._hit('book:ip:' || public.client_ip(), 20, interval '1 hour');
    perform public._hit('book:user:' || auth.uid(), 15, interval '1 hour');
  end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Please enter your name.'; end if;
  if coalesce(p_phone, '') !~ '^[6-9][0-9]{9}$' then raise exception 'Enter a valid 10-digit mobile number.'; end if;
  if p_mode not in ('In-clinic','Video call') then raise exception 'Choose in-clinic or video call.'; end if;
  if p_as_guest and not v_staff then raise exception 'Staff access only.'; end if;

  -- 2. One-time phone check on the first booking (only when switched on)
  if not v_staff and public.setting_on('require_phone_otp')
     and not exists (select 1 from public.bookings where user_id = auth.uid()) then
    select phone, phone_confirmed_at into v_auth_phone, v_confirmed from auth.users where id = auth.uid();
    if v_confirmed is null or coalesce(v_auth_phone, '') not in ('91' || p_phone, '+91' || p_phone) then
      raise exception 'PHONE_VERIFY: Please confirm your mobile number to book your first session.';
    end if;
  end if;

  if not v_staff and (select count(*) from public.bookings where phone = p_phone and status = 'booked' and starts_at > now()) >= 5 then
    raise exception 'This number already has 5 upcoming sessions. Please call us to book more.';
  end if;

  -- Membership rules (not for staff)
  if not v_staff then
    select * into v_svc from public.services where id = p_service and active;
    if not found then raise exception 'That service is not available.'; end if;
    if not v_svc.is_free then
      if not public.is_member() then
        raise exception 'MEMBERS_ONLY: This session is part of a personalised plan. Request a plan, or book your free session first.';
      end if;
    else
      perform pg_advisory_xact_lock(hashtext('triveni-free:' || p_phone));
      if exists (
        select 1 from public.bookings b join public.services s on s.id = b.service_id
         where s.is_free and b.status <> 'cancelled'
           and (b.phone = p_phone or b.user_id = auth.uid())
      ) then
        raise exception 'FREE_USED: You have already used your free session. Request a personalised plan to keep booking.';
      end if;
    end if;
  end if;

  v_svc := public._check_slot(p_service, p_starts_at);
  insert into public.bookings (user_id, service_id, service_name, starts_at, mode, name, phone, note, created_by)
  values (case when p_as_guest then null else auth.uid() end, v_svc.id, v_svc.name, p_starts_at, p_mode,
          trim(p_name), p_phone, left(coalesce(p_note, ''), 500), auth.uid())
  returning * into v_row;

  -- Keep the client's profile phone filled in (handy for the team and for reminders)
  if not p_as_guest then
    update public.profiles set phone = p_phone where id = auth.uid() and coalesce(phone, '') = '';
  end if;
  return v_row;
end $$;

revoke execute on function public.create_booking(text, timestamptz, text, text, text, text, boolean) from public, anon;
grant execute on function public.create_booking(text, timestamptz, text, text, text, text, boolean) to authenticated;
