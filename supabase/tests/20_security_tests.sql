-- LOCAL TEST ONLY. Run after 00 stub, migrations 001–004, and 10_rls_and_booking_tests.sql.
\set ON_ERROR_STOP 0
create table if not exists public._sec(n serial, name text, ok boolean, detail text);
grant all on public._sec to anon, authenticated; grant usage on sequence public._sec_n_seq to anon, authenticated;
create or replace function pg_temp.slots(n int) returns setof timestamptz language sql as $$
  select ((d::date)::text || ' ' || r.slot_time::text || '+05:30')::timestamptz
  from generate_series(current_date + 2, current_date + 40, interval '1 day') d
  join public.availability_rules r on r.weekday = extract(dow from d) and r.active
  where not exists (select 1 from public.blocked_dates b where b.blocked_on = d::date)
  order by 1 limit n $$;
create temp table sl as select s, row_number() over () as i from pg_temp.slots(40) s;
grant select on sl to anon, authenticated;

-- ═══ Guest from IP 1.1.1.1: 20 bookings allowed, 21st blocked ═══
set role anon; select set_config('request.jwt.claim.sub','',false);
select set_config('request.headers','{"x-forwarded-for":"1.1.1.1, 10.0.0.1"}',false);
do $$ declare j int; ok int := 0; last text := ''; begin
  for j in 1..21 loop
    begin perform public.create_booking('mind-sleep',(select s from sl where sl.i=j),'In-clinic','Guest Spam','9'||lpad(j::text,9,'0'),''); ok := ok+1;
    exception when others then last := sqlerrm; end;
  end loop;
  insert into _sec(name,ok,detail) values ('guest IP limited to 20 bookings/hour', ok = 20 and last like 'Too many attempts%', ok||' ok; '||last);
end $$;
-- a different IP is unaffected
select set_config('request.headers','{"x-forwarded-for":"2.2.2.2"}',false);
do $$ begin perform public.create_booking('mind-sleep',(select s from sl where sl.i=22),'In-clinic','Other Guest','9555555555','');
  insert into _sec(name,ok) values ('other IP still allowed', true);
exception when others then insert into _sec(name,ok,detail) values ('other IP still allowed', false, sqlerrm); end $$;
do $$ begin perform count(*) from public.rate_limits; insert into _sec(name,ok,detail) values ('rate_limits table hidden from API', false,'readable');
exception when insufficient_privilege then insert into _sec(name,ok) values ('rate_limits table hidden from API', true); end $$;
do $$ begin perform public._hit('x',1,interval '1 hour'); insert into _sec(name,ok) values ('_hit not callable from API', false);
exception when insufficient_privilege then insert into _sec(name,ok) values ('_hit not callable from API', true); end $$;
reset role;

-- ═══ Signed-in client: membership requests limited to 5/day ═══
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
select set_config('request.headers','{"x-forwarded-for":"3.3.3.3"}',false);
do $$ declare m public.memberships; last text; begin
  m := public.request_membership('monthly');
  begin perform public.request_membership('annual'); exception when others then last := sqlerrm; end;
  insert into _sec(name,ok,detail) values ('repeat membership requests refused', m.status = 'pending' and last like 'You already have%', last);
end $$;
-- progress date sanity
do $$ begin insert into public.progress_entries(user_id,entry_date,weight_kg) values (auth.uid(), current_date + 400, 70);
  insert into _sec(name,ok) values ('future check-in date rejected', false);
exception when others then insert into _sec(name,ok,detail) values ('future check-in date rejected', sqlerrm like 'Check-in date%', sqlerrm); end $$;
reset role;

-- ═══ Staff exempt from booking limits ═══
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
select set_config('request.headers','{"x-forwarded-for":"1.1.1.1"}',false);
do $$ begin perform public.create_booking('mind-sleep',(select s from sl where sl.i=23),'In-clinic','Walk In','9444444444','',true);
  insert into _sec(name,ok) values ('staff exempt from IP limit', true);
exception when others then insert into _sec(name,ok,detail) values ('staff exempt from IP limit', false, sqlerrm); end $$;
reset role;

-- service id format
do $$ begin insert into public.services(id,pillar,name) values ('Bad Id!<x>','mind','Hack'); insert into _sec(name,ok) values ('service id format enforced', false);
exception when others then insert into _sec(name,ok,detail) values ('service id format enforced', true, sqlerrm); end $$;

-- ═══ 005: staff powers need an MFA (aal2) session ═══
\i supabase/migrations/005_require_admin_mfa.sql
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
select set_config('request.jwt.claims','{"aal":"aal1"}',false);
insert into _sec(name,ok,detail) select 'MFA: staff without 2nd step sees only own bookings', (select count(*) from public.bookings where user_id is distinct from auth.uid())=0, (select count(*) from public.bookings)::text;
select set_config('request.jwt.claims','{"aal":"aal2"}',false);
insert into _sec(name,ok,detail) select 'MFA: staff with 2nd step sees all bookings', (select count(*) from public.bookings) > 3, (select count(*) from public.bookings)::text;
reset role;
select n, case when ok then 'PASS' else 'FAIL' end as result, name, coalesce(detail,'') from _sec order by n;