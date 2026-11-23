-- ════════════════════════════════════════════════════════════════
-- Triveni Wellness · 006 · Members-only booking (run after 004)
--   • Paid services: only clients with an ACTIVE Triveni Plus membership
--     (a pending request is not enough). Guests must sign in and join.
--   • Free services (demo week, free consultation): anyone, but ONE free
--     session per person, matched by account OR phone number.
--     A cancelled free session does not count, so it can be rebooked.
--   • Staff are exempt (walk-ins, phone bookings).
-- Safe to re-run.
-- ════════════════════════════════════════════════════════════════

-- Which services are free (admins can change this in Admin → Services)
alter table public.services add column if not exists is_free boolean not null default false;
update public.services set is_free = true where id in ('free-demo-week', 'free-consult');

-- Does the signed-in user have an active membership?
drop function if exists public.is_member(uuid);
create or replace function public.is_member() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and exists (
    select 1 from public.memberships
     where user_id = auth.uid() and status = 'active'
       and (renews_at is null or renews_at >= current_date - 7));
$$;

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

  -- Membership rules (not for staff)
  if not v_staff then
    select * into v_svc from public.services where id = p_service and active;
    if not found then raise exception 'That service is not available.'; end if;
    if not v_svc.is_free then
      if auth.uid() is null then
        raise exception 'MEMBERS_ONLY: Please sign in and join Triveni Plus to book this session.';
      end if;
      if not public.is_member() then
        raise exception 'MEMBERS_ONLY: This session is for Triveni Plus members. Join a plan, or book your free session first.';
      end if;
    else
      perform pg_advisory_xact_lock(hashtext('triveni-free:' || p_phone));
      if exists (
        select 1 from public.bookings b join public.services s on s.id = b.service_id
         where s.is_free and b.status <> 'cancelled'
           and (b.phone = p_phone or (auth.uid() is not null and b.user_id = auth.uid()))
      ) then
        raise exception 'FREE_USED: You have already used your free session. Join Triveni Plus to keep booking.';
      end if;
    end if;
  end if;

  v_svc := public._check_slot(p_service, p_starts_at);
  insert into public.bookings (user_id, service_id, service_name, starts_at, mode, name, phone, note, created_by)
  values (case when p_as_guest then null else auth.uid() end, v_svc.id, v_svc.name, p_starts_at, p_mode,
          trim(p_name), p_phone, left(coalesce(p_note, ''), 500), auth.uid())
  returning * into v_row;
  return v_row;
end $$;

revoke execute on function public.create_booking(text, timestamptz, text, text, text, text, boolean) from public;
grant execute on function public.create_booking(text, timestamptz, text, text, text, text, boolean) to anon, authenticated;
revoke execute on function public.is_member() from public, anon;
grant execute on function public.is_member() to authenticated;