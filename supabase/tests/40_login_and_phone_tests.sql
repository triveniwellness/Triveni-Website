-- LOCAL TEST ONLY. Run after 00 stub and migrations 001–007.
-- The stub's auth.users needs the phone columns real Supabase has:
alter table auth.users add column if not exists phone text, add column if not exists phone_confirmed_at timestamptz;
\set ON_ERROR_STOP 0
create table if not exists public._t7(n serial, name text, ok boolean, detail text);
grant all on public._t7 to anon, authenticated; grant usage on sequence public._t7_n_seq to anon, authenticated;
create temp table s7 as select s, row_number() over () as i from (
  select ((d::date)::text || ' ' || r.slot_time::text || '+05:30')::timestamptz s
  from generate_series(current_date + 45, current_date + 90, interval '1 day') d
  join public.availability_rules r on r.weekday = extract(dow from d) and r.active
  where not exists (select 1 from public.blocked_dates b where b.blocked_on = d::date) order by 1 limit 30) x;
grant select on s7 to anon, authenticated;
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000f1','a@x.in','{"full_name":"Asha"}'),
 ('00000000-0000-0000-0000-0000000000f2','b@x.in','{"full_name":"Bina","phone":"9000000202"}'),
 ('00000000-0000-0000-0000-0000000000f3','c@x.in','{"full_name":"Chetan","phone":"9000000203"}');

-- 1. Guests cannot book at all
set role anon; select set_config('request.jwt.claim.sub','',false); select set_config('request.headers','{"x-forwarded-for":"8.8.8.1"}',false);
do $$ begin perform public.create_booking('free-consult',(select s from s7 where i=1),'In-clinic','Guest','9000000201','');
  insert into _t7(name,ok) values ('guest cannot book', false);
exception when others then insert into _t7(name,ok,detail) values ('guest cannot book', sqlerrm like '%permission denied%' or sqlerrm like 'LOGIN_REQUIRED:%', sqlerrm); end $$;
reset role;

-- 2. Phone check OFF (default): signed-in client books normally; empty profile phone gets filled
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f1',false); select set_config('request.headers','{"x-forwarded-for":"8.8.8.2"}',false);
do $$ begin perform public.create_booking('free-consult',(select s from s7 where i=2),'Video call','Asha','9000000201','');
  insert into _t7(name,ok) values ('signed-in client can book (check off)', true);
exception when others then insert into _t7(name,ok,detail) values ('signed-in client can book (check off)', false, sqlerrm); end $$;
reset role;
insert into _t7(name,ok,detail) select 'empty profile phone filled from booking', phone = '9000000201', phone from public.profiles where id='00000000-0000-0000-0000-0000000000f1';
insert into _t7(name,ok) select 'clients cannot read settings', not has_table_privilege('authenticated','public.app_settings','select');

-- 3. Switch the phone check ON
update public.app_settings set value = 'true' where key = 'require_phone_otp';

-- Bina: first booking, number not confirmed → asked to verify
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f2',false); select set_config('request.headers','{"x-forwarded-for":"8.8.8.3"}',false);
do $$ begin perform public.create_booking('free-consult',(select s from s7 where i=3),'In-clinic','Bina','9000000202','');
  insert into _t7(name,ok) values ('first booking needs a confirmed number', false);
exception when others then insert into _t7(name,ok,detail) values ('first booking needs a confirmed number', sqlerrm like 'PHONE_VERIFY:%', sqlerrm); end $$;
reset role;
-- Bina confirms a DIFFERENT number by SMS than the one she books with → still refused
update auth.users set phone='919000000299', phone_confirmed_at=now() where id='00000000-0000-0000-0000-0000000000f2';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f2',false);
do $$ begin perform public.create_booking('free-consult',(select s from s7 where i=3),'In-clinic','Bina','9000000202','');
  insert into _t7(name,ok) values ('booking number must match the confirmed one', false);
exception when others then insert into _t7(name,ok,detail) values ('booking number must match the confirmed one', sqlerrm like 'PHONE_VERIFY:%', sqlerrm); end $$;
reset role;
-- Bina confirms the number she books with → allowed
update auth.users set phone='919000000202' where id='00000000-0000-0000-0000-0000000000f2';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f2',false);
do $$ begin perform public.create_booking('free-consult',(select s from s7 where i=3),'In-clinic','Bina','9000000202','');
  insert into _t7(name,ok) values ('confirmed number can book', true);
exception when others then insert into _t7(name,ok,detail) values ('confirmed number can book', false, sqlerrm); end $$;
reset role;

-- Asha already booked before the check was switched on → not asked again
insert into public.memberships(user_id,plan,status,started_at,renews_at,provider) values ('00000000-0000-0000-0000-0000000000f1','monthly','active',current_date,current_date+30,'manual');
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f1',false);
do $$ begin perform public.create_booking('mind-stress',(select s from s7 where i=4),'In-clinic','Asha','9000000201','');
  insert into _t7(name,ok) values ('later bookings are not asked again', true);
exception when others then insert into _t7(name,ok,detail) values ('later bookings are not asked again', false, sqlerrm); end $$;
reset role;

-- Staff (admin booking for a walk-in) is never asked
update public.profiles set role='admin' where id='00000000-0000-0000-0000-0000000000f3';
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f3',false);
select set_config('request.jwt.claims','{"aal":"aal2"}',false);
do $$ begin perform public.create_booking('free-consult',(select s from s7 where i=5),'In-clinic','Walk-in','9000000204','',true);
  insert into _t7(name,ok) values ('staff walk-in booking not asked', true);
exception when others then insert into _t7(name,ok,detail) values ('staff walk-in booking not asked', false, sqlerrm); end $$;
reset role;

update public.app_settings set value = 'false' where key = 'require_phone_otp';
select n, case when ok then 'PASS' else 'FAIL' end as result, name, detail from public._t7 order by n;
