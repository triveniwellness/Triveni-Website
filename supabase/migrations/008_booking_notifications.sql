-- 008: Booking emails, Google Calendar events and 25-minute reminders
--
-- How it works
--   • A trigger on bookings calls the Edge Function "booking-notify" when a booking is
--     created, moved to a new time or cancelled (by the client or by the team).
--   • A pg_cron job runs every minute and sends the reminder for sessions that start
--     within the next 25 minutes, once per booking (moving a booking resets it).
--   • The calls go out through pg_net AFTER the booking is saved. If anything fails
--     (function not deployed yet, email down) the booking itself is never affected.
--   • The function address and a shared secret live in Supabase Vault, not in code.
--
-- Before running: Database → Extensions → enable pg_net and pg_cron (if not already on).

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

alter table public.bookings add column if not exists reminder_sent_at timestamptz;

-- Function address + shared secret (created once; re-running keeps the existing values)
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'notify_url') then
    perform vault.create_secret('https://svordrorwjphzzqxqhbl.supabase.co/functions/v1/booking-notify', 'notify_url');
  end if;
  if not exists (select 1 from vault.secrets where name = 'notify_secret') then
    perform vault.create_secret(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'notify_secret');
  end if;
end $$;

-- Sends one event to the Edge Function. Never raises: a booking must not fail because of a notification.
create or replace function public._notify_booking(p_id uuid, p_event text)
returns void language plpgsql security definer set search_path = public as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'notify_url';
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'notify_secret';
  if v_url is null or v_secret is null then return; end if;
  perform net.http_post(
    url := v_url,
    body := jsonb_build_object('id', p_id, 'event', p_event),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
    timeout_milliseconds := 15000
  );
exception when others then
  raise warning 'booking notification % for % not sent: %', p_event, p_id, sqlerrm;
end $$;
revoke execute on function public._notify_booking(uuid, text) from public, anon, authenticated;

-- New / moved / cancelled → notify
create or replace function public._bookings_notify()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.status = 'booked' then perform public._notify_booking(new.id, 'created'); end if;
  elsif new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    perform public._notify_booking(new.id, 'cancelled');
  elsif new.status = 'booked' and new.starts_at is distinct from old.starts_at then
    perform public._notify_booking(new.id, 'rescheduled');
  end if;
  return null;
end $$;
revoke execute on function public._bookings_notify() from public, anon, authenticated;

drop trigger if exists bookings_notify on public.bookings;
create trigger bookings_notify
  after insert or update of status, starts_at on public.bookings
  for each row execute function public._bookings_notify();

-- A moved booking gets a fresh reminder
create or replace function public._bookings_reset_reminder()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.starts_at is distinct from old.starts_at then new.reminder_sent_at := null; end if;
  return new;
end $$;
revoke execute on function public._bookings_reset_reminder() from public, anon, authenticated;

drop trigger if exists bookings_reset_reminder on public.bookings;
create trigger bookings_reset_reminder
  before update of starts_at on public.bookings
  for each row execute function public._bookings_reset_reminder();

-- Reminders: every booked session starting within 25 minutes that hasn't had one yet
create or replace function public._send_due_reminders()
returns integer language plpgsql security definer set search_path = public as $$
declare r record; n integer := 0;
begin
  for r in
    update public.bookings set reminder_sent_at = now()
     where status = 'booked' and reminder_sent_at is null
       and starts_at > now() and starts_at <= now() + interval '25 minutes'
    returning id
  loop
    perform public._notify_booking(r.id, 'reminder');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public._send_due_reminders() from public, anon, authenticated;

-- Run it every minute (re-running this file replaces the job instead of adding a second one)
select cron.unschedule(jobid) from cron.job where jobname = 'booking-reminders';
select cron.schedule('booking-reminders', '* * * * *', 'select public._send_due_reminders()');
