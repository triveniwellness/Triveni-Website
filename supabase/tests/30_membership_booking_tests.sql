-- LOCAL TEST ONLY. Run after 00 stub, migrations 001–004, tests 10 and 20, then migrations 006 (and 007).
-- Since 007 guests cannot book at all, so the guest cases below expect a refusal.
\set ON_ERROR_STOP 0
create table if not exists public._mem(n serial, name text, ok boolean, detail text);
grant all on public._mem to anon, authenticated; grant usage on sequence public._mem_n_seq to anon, authenticated;
create temp table s6 as select s, row_number() over () as i from (
  select ((d::date)::text || ' ' || r.slot_time::text || '+05:30')::timestamptz s
  from generate_series(current_date + 45, current_date + 90, interval '1 day') d
  join public.availability_rules r on r.weekday = extract(dow from d) and r.active
  where not exists (select 1 from public.blocked_dates b where b.blocked_on = d::date) order by 1 limit 30) x;
grant select on s6 to anon, authenticated;
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000e1','new@x.in','{"full_name":"New Client","phone":"9000000101"}'),
 ('00000000-0000-0000-0000-0000000000e2','pend@x.in','{"full_name":"Pending Client","phone":"9000000102"}'),
 ('00000000-0000-0000-0000-0000000000e3','mem@x.in','{"full_name":"Member Client","phone":"9000000103"}');
insert into public.memberships(user_id,plan,status,provider) values ('00000000-0000-0000-0000-0000000000e2','monthly','pending','request');
insert into public.memberships(user_id,plan,status,started_at,renews_at,provider) values ('00000000-0000-0000-0000-0000000000e3','monthly','active',current_date,current_date+30,'manual');

-- New client (no membership)
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e1',false); select set_config('request.headers','{"x-forwarded-for":"7.7.7.1"}',false);
do $$ begin perform public.create_booking('mind-stress',(select s from s6 where i=1),'In-clinic','New Client','9000000101','');
  insert into _mem(name,ok) values ('non-member cannot book paid session', false);
exception when others then insert into _mem(name,ok,detail) values ('non-member cannot book paid session', sqlerrm like 'MEMBERS_ONLY:%', sqlerrm); end $$;
do $$ begin perform public.create_booking('free-consult',(select s from s6 where i=2),'In-clinic','New Client','9000000101','');
  insert into _mem(name,ok) values ('non-member can book one free session', true);
exception when others then insert into _mem(name,ok,detail) values ('non-member can book one free session', false, sqlerrm); end $$;
do $$ begin perform public.create_booking('free-demo-week',(select s from s6 where i=3),'In-clinic','New Client','9000000101','');
  insert into _mem(name,ok) values ('second free session refused', false);
exception when others then insert into _mem(name,ok,detail) values ('second free session refused', sqlerrm like 'FREE_USED:%', sqlerrm); end $$;
-- cancel the free one, then it can be rebooked
do $$ declare v uuid; begin select id into v from public.bookings where user_id = auth.uid() and service_id='free-consult';
  perform public.cancel_booking(v);
  perform public.create_booking('free-demo-week',(select s from s6 where i=4),'In-clinic','New Client','9000000101','');
  insert into _mem(name,ok) values ('cancelled free session can be rebooked', true);
exception when others then insert into _mem(name,ok,detail) values ('cancelled free session can be rebooked', false, sqlerrm); end $$;
reset role;

-- Guest using the same phone number as the client above
set role anon; select set_config('request.jwt.claim.sub','',false); select set_config('request.headers','{"x-forwarded-for":"7.7.7.2"}',false);
do $$ begin perform public.create_booking('free-consult',(select s from s6 where i=5),'In-clinic','Same Phone','9000000101','');
  insert into _mem(name,ok) values ('free session matched by phone (guest)', false);
exception when others then insert into _mem(name,ok,detail) values ('free session matched by phone (guest)', sqlerrm like 'FREE_USED:%' or sqlerrm like 'permission denied%', sqlerrm); end $$;
do $$ begin perform public.create_booking('body-nutrition',(select s from s6 where i=6),'In-clinic','Guest','9000000201','');
  insert into _mem(name,ok) values ('guest cannot book paid session', false);
exception when others then insert into _mem(name,ok,detail) values ('guest cannot book paid session', sqlerrm like 'MEMBERS_ONLY:%Please sign in%' or sqlerrm like 'permission denied%', sqlerrm); end $$;
do $$ begin perform public.create_booking('free-consult',(select s from s6 where i=7),'In-clinic','Guest','9000000201','');
  insert into _mem(name,ok) values ('guest cannot book a free session either (007)', false);
exception when others then insert into _mem(name,ok,detail) values ('guest cannot book a free session either (007)', sqlerrm like 'permission denied%', sqlerrm); end $$;
do $$ begin perform public.is_member(); insert into _mem(name,ok) values ('is_member() not callable by guests', false);
exception when insufficient_privilege then insert into _mem(name,ok) values ('is_member() not callable by guests', true); end $$;
reset role;

-- Pending request is not enough
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e2',false); select set_config('request.headers','{"x-forwarded-for":"7.7.7.3"}',false);
do $$ begin perform public.create_booking('aes-skincare',(select s from s6 where i=8),'In-clinic','Pending Client','9000000102','');
  insert into _mem(name,ok) values ('pending membership cannot book paid session', false);
exception when others then insert into _mem(name,ok,detail) values ('pending membership cannot book paid session', sqlerrm like 'MEMBERS_ONLY:%', sqlerrm); end $$;
reset role;

-- Active member can book paid sessions
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000e3',false); select set_config('request.headers','{"x-forwarded-for":"7.7.7.4"}',false);
do $$ begin perform public.create_booking('aes-skincare',(select s from s6 where i=9),'In-clinic','Member Client','9000000103','');
  perform public.create_booking('mind-stress',(select s from s6 where i=10),'Video call','Member Client','9000000103','');
  insert into _mem(name,ok) values ('active member can book paid sessions', true);
exception when others then insert into _mem(name,ok,detail) values ('active member can book paid sessions', false, sqlerrm); end $$;
insert into _mem(name,ok) select 'member sees is_member() = true', public.is_member();
reset role;

-- Staff walk-in for a paid service (no membership needed)
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false); select set_config('request.jwt.claims','{"aal":"aal2"}',false);
do $$ begin perform public.create_booking('body-weight',(select s from s6 where i=11),'In-clinic','Walk In Two','9333333333','',true);
  insert into _mem(name,ok) values ('staff walk-in skips membership rule', true);
exception when others then insert into _mem(name,ok,detail) values ('staff walk-in skips membership rule', false, sqlerrm); end $$;
reset role;
select n, case when ok then 'PASS' else 'FAIL' end as result, name, coalesce(detail,'') from _mem order by n;