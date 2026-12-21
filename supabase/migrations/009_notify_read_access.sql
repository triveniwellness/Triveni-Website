-- 009: the booking-notify Edge Function reads bookings with the service role.
-- In this project service_role had no table privileges, so the function failed with
-- "permission denied for table bookings". Read-only access to the three tables it needs:
grant usage on schema public to service_role;
grant select on public.bookings, public.services, public.profiles to service_role;
