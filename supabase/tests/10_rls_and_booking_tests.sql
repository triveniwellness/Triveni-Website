-- LOCAL TEST ONLY. Run on a throwaway Postgres after 00_local_supabase_stub.sql and the three migrations.
-- Never run against your real Supabase project (it creates test users and data).
\set ON_ERROR_STOP 0
\pset footer off
-- helpers
create or replace function pg_temp.next_dow(d int) returns date language sql as $$
  select (current_date + i)::date from generate_series(2, 9) i where extract(dow from current_date + i) = d limit 1 $$;
create table public._results(n serial, name text, ok boolean, detail text);
grant all on public._results to anon, authenticated; grant usage on sequence public._results_n_seq to anon, authenticated;

-- users
insert into auth.users(id,email,raw_user_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','a@x.in','{"full_name":"Asha Client","phone":"+91 98765 43210"}'),
 ('00000000-0000-0000-0000-00000000000b','b@x.in','{"full_name":"Bina Client","phone":"12345"}'),
 ('00000000-0000-0000-0000-00000000000c','staff@x.in','{"full_name":"Sam Staff"}'),
 ('00000000-0000-0000-0000-0000000000ad','admin@x.in','{"name":"Google Admin"}');
update public.profiles set role='staff' where email='staff@x.in';
update public.profiles set role='admin' where email='admin@x.in';
insert into _results(name,ok,detail) select 'profile trigger + phone cleanup', (select phone from profiles where email='a@x.in')='9876543210' and (select phone from profiles where email='b@x.in')='' and (select full_name from profiles where email='admin@x.in')='Google Admin', null;

create temp table t as select (pg_temp.next_dow(1)::text||' 10:00:00+05:30')::timestamptz as mon10,
  (pg_temp.next_dow(1)::text||' 10:15:00+05:30')::timestamptz as mon1015,
  (pg_temp.next_dow(0)::text||' 10:00:00+05:30')::timestamptz as sun10,
  (pg_temp.next_dow(2)::text||' 11:30:00+05:30')::timestamptz as tue1130,
  pg_temp.next_dow(3) as wed;
grant select on t to anon, authenticated;

-- ═══ as ANON ═══
set role anon; select set_config('request.jwt.claim.sub','',false);
do $$ begin
  perform public.create_booking('mind-stress',(select mon10 from t),'In-clinic','Guest One','9000000001','');
  insert into _results(name,ok) values ('anon guest booking allowed', true);
exception when others then insert into _results(name,ok,detail) values ('anon guest booking allowed', false, sqlerrm); end $$;
do $$ begin perform count(*) from public.bookings; insert into _results(name,ok,detail) values ('anon cannot read bookings', false, 'read allowed');
exception when insufficient_privilege then insert into _results(name,ok) values ('anon cannot read bookings', true); end $$;
insert into _results(name,ok,detail) select 'anon sees slot counts', (select n from public.get_slot_counts(current_date, current_date+10) where starts_at=(select mon10 from t))=1, null;
insert into _results(name,ok,detail) select 'anon reads services', (select count(*) from public.services)=13, null;
do $$ begin perform public.create_booking('mind-stress',(select mon10 from t),'In-clinic','Guest','9000000001','',true); insert into _results(name,ok,detail) values ('anon cannot use as_guest flag', false,'allowed');
exception when others then insert into _results(name,ok,detail) values ('anon cannot use as_guest flag', sqlerrm like 'Staff access%', sqlerrm); end $$;
reset role;

-- ═══ as CLIENT A ═══
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
do $$ declare b public.bookings; begin
  b := public.create_booking('body-nutrition',(select mon10 from t),'Video call','Asha Client','9876543210','hello');
  insert into _results(name,ok,detail) values ('client booking linked to user', b.user_id = auth.uid() and b.service_name='Nutrition Counselling', null);
end $$;
do $$ begin perform public.create_booking('body-nutrition',(select mon10 from t),'In-clinic','Asha','9876543210','');
  insert into _results(name,ok,detail) values ('capacity 2 enforced', false, 'third booking accepted');
exception when others then insert into _results(name,ok,detail) values ('capacity 2 enforced', sqlerrm like 'Sorry, that slot%', sqlerrm); end $$;
do $$ begin perform public.create_booking('body-nutrition',(select sun10 from t),'In-clinic','Asha','9876543210','');
  insert into _results(name,ok) values ('sunday rejected', false);
exception when others then insert into _results(name,ok,detail) values ('sunday rejected', sqlerrm like 'That time is not%', sqlerrm); end $$;
do $$ begin perform public.create_booking('body-nutrition',(select mon1015 from t),'In-clinic','Asha','9876543210','');
  insert into _results(name,ok) values ('off-grid time rejected', false);
exception when others then insert into _results(name,ok,detail) values ('off-grid time rejected', sqlerrm like 'That time is not%', sqlerrm); end $$;
do $$ begin perform public.create_booking('body-nutrition',now()-interval '1 day','In-clinic','Asha','9876543210','');
  insert into _results(name,ok) values ('past rejected', false);
exception when others then insert into _results(name,ok,detail) values ('past rejected', sqlerrm like 'Please choose a future%', sqlerrm); end $$;
do $$ begin perform public.create_booking('body-nutrition',(select tue1130 from t),'In-clinic','A','98765','');
  insert into _results(name,ok) values ('bad name/phone rejected', false);
exception when others then insert into _results(name,ok,detail) values ('bad name/phone rejected', true, sqlerrm); end $$;
do $$ begin insert into public.bookings(service_id,service_name,starts_at,name,phone) values ('mind-stress','x',(select tue1130 from t),'Asha','9876543210');
  insert into _results(name,ok) values ('direct insert into bookings blocked', false);
exception when others then insert into _results(name,ok,detail) values ('direct insert into bookings blocked', true, sqlerrm); end $$;
insert into _results(name,ok,detail) select 'client sees only own bookings', (select count(*) from public.bookings)=1, (select count(*) from public.bookings)::text;
do $$ begin update public.profiles set role='admin' where id=auth.uid(); insert into _results(name,ok) values ('client cannot self-promote', (select role from profiles where id=auth.uid())='client');
exception when others then insert into _results(name,ok,detail) values ('client cannot self-promote', true, sqlerrm); end $$;
update public.profiles set full_name='Asha K' where id=auth.uid();
update public.bookings set status='completed' where user_id=auth.uid();
insert into _results(name,ok) select 'client cannot change booking status', (select count(*) from bookings where status='completed')=0;
insert into _results(name,ok) select 'client can edit own name', (select full_name from profiles where id=auth.uid())='Asha K';
insert into _results(name,ok,detail) select 'client sees only own profile', (select count(*) from public.profiles)=1, null;
-- progress
insert into public.progress_entries(user_id,entry_date,weight_kg,mood) values (auth.uid(), current_date, 70.5, 4);
do $$ begin insert into public.progress_entries(user_id,entry_date,weight_kg) values ('00000000-0000-0000-0000-00000000000b', current_date, 60);
  insert into _results(name,ok) values ('cannot write progress for others', false);
exception when others then insert into _results(name,ok,detail) values ('cannot write progress for others', true, sqlerrm); end $$;
-- membership
do $$ declare m public.memberships; begin m := public.request_membership('monthly'); insert into _results(name,ok,detail) values ('membership request', m.status='pending', null); end $$;
do $$ begin perform public.request_membership('annual'); insert into _results(name,ok) values ('duplicate membership blocked', false);
exception when others then insert into _results(name,ok,detail) values ('duplicate membership blocked', sqlerrm like 'You already have%', sqlerrm); end $$;
update public.memberships set status='active' where user_id=auth.uid();
insert into _results(name,ok) select 'client cannot activate own membership', (select status from memberships where user_id=auth.uid())='pending';
do $$ begin perform public.set_role('00000000-0000-0000-0000-00000000000b','admin'); insert into _results(name,ok) values ('client cannot set roles', false);
exception when others then insert into _results(name,ok,detail) values ('client cannot set roles', true, sqlerrm); end $$;
do $$ begin insert into public.services(id,pillar,name) values ('x','mind','Hack'); insert into _results(name,ok) values ('client cannot add services', false);
exception when others then insert into _results(name,ok,detail) values ('client cannot add services', true, sqlerrm); end $$;
reset role;

-- a booking for A within cutoff (inserted as owner) and a booking for A to reschedule
insert into public.bookings(user_id,service_id,service_name,starts_at,name,phone) values ('00000000-0000-0000-0000-00000000000a','mind-stress','Stress',now()+interval '1 hour','Asha','9876543210');

-- ═══ as CLIENT B ═══
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
insert into _results(name,ok,detail) select 'B cannot see A bookings', (select count(*) from public.bookings)=0, null;
insert into _results(name,ok,detail) select 'B cannot see A progress', (select count(*) from public.progress_entries)=0, null;
do $$ begin perform public.cancel_booking((select id from public.bookings limit 1)); exception when others then null; end $$;
reset role;
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000b',false);
do $$ declare v uuid; begin
  reset role; select id into v from public.bookings where user_id='00000000-0000-0000-0000-00000000000a' and service_id='body-nutrition';
  set role authenticated;
  perform public.cancel_booking(v); insert into _results(name,ok) values ('B cannot cancel A booking', false);
exception when others then insert into _results(name,ok,detail) values ('B cannot cancel A booking', sqlerrm like 'Booking not found%', sqlerrm); end $$;
reset role;

-- ═══ as CLIENT A again: cutoff + reschedule ═══
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
do $$ begin perform public.cancel_booking((select id from public.bookings where starts_at < now()+interval '2 hours'));
  insert into _results(name,ok) values ('client cutoff enforced', false);
exception when others then insert into _results(name,ok,detail) values ('client cutoff enforced', sqlerrm like 'Bookings can be changed up to 3%', sqlerrm); end $$;
do $$ declare b public.bookings; begin
  b := public.reschedule_booking((select id from public.bookings where service_id='body-nutrition'), (select tue1130 from t));
  insert into _results(name,ok,detail) values ('client reschedule works', b.starts_at=(select tue1130 from t), null);
end $$;
do $$ declare b public.bookings; begin
  b := public.cancel_booking((select id from public.bookings where service_id='body-nutrition'));
  insert into _results(name,ok) values ('client cancel works', b.status='cancelled');
end $$;
reset role;

-- ═══ as STAFF ═══
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000c',false);
insert into _results(name,ok,detail) select 'staff sees all bookings', (select count(*) from public.bookings)=3, (select count(*) from public.bookings)::text;
insert into _results(name,ok,detail) select 'staff sees all progress', (select count(*) from public.progress_entries)=1, null;
do $$ declare b public.bookings; begin
  b := public.cancel_booking((select id from public.bookings where starts_at < now()+interval '2 hours'));
  insert into _results(name,ok) values ('staff can cancel inside cutoff', b.status='cancelled');
end $$;
do $$ declare b public.bookings; begin
  b := public.create_booking('mind-stress',(select tue1130 from t),'In-clinic','Walk In','9111111111','',true);
  insert into _results(name,ok) values ('staff walk-in booking (guest)', b.user_id is null);
end $$;
update public.memberships set status='active', started_at=current_date, renews_at=current_date+30 where user_id='00000000-0000-0000-0000-00000000000a';
insert into _results(name,ok) select 'staff activates membership', (select status from memberships where user_id='00000000-0000-0000-0000-00000000000a')='active';
insert into public.blocked_dates values ((select wed from t),'Holiday');
do $$ begin perform public.create_booking('mind-stress',((select wed from t)::text||' 10:00:00+05:30')::timestamptz,'In-clinic','Walk In','9111111111','');
  insert into _results(name,ok) values ('blocked date rejected', false);
exception when others then insert into _results(name,ok,detail) values ('blocked date rejected', sqlerrm like 'The clinic is closed%', sqlerrm); end $$;
do $$ begin perform public.set_role('00000000-0000-0000-0000-00000000000b','staff'); insert into _results(name,ok) values ('staff (non-admin) cannot set roles', false);
exception when others then insert into _results(name,ok,detail) values ('staff (non-admin) cannot set roles', true, sqlerrm); end $$;
update public.services set active=false where id='aes-skin';
update public.bookings set status='completed' where name='Guest One';
insert into _results(name,ok) select 'staff can mark booking completed', (select status from bookings where name='Guest One')='completed';
reset role;

-- ═══ as ADMIN ═══
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000ad',false);
select public.set_role('00000000-0000-0000-0000-00000000000b','staff');
insert into _results(name,ok) select 'admin can set roles', (select role from profiles where email='b@x.in')='staff';
do $$ begin perform public.set_role(auth.uid(),'client'); insert into _results(name,ok) values ('admin cannot demote self', false);
exception when others then insert into _results(name,ok,detail) values ('admin cannot demote self', true, sqlerrm); end $$;
reset role;
set role anon; select set_config('request.jwt.claim.sub','',false);
insert into _results(name,ok,detail) select 'inactive service hidden from public', (select count(*) from public.services)=12, null;
reset role;
select n, case when ok then 'PASS' else 'FAIL' end as result, name, coalesce(detail,'') as detail from _results order by n;
