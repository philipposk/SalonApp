-- Lean release checks. Run only on a fresh isolated database; transaction rolls back every fixture.
begin;
update salon.site_settings set data=data||jsonb_build_object('mail','{"client":false,"salon":false}'::jsonb,'hours',(select jsonb_agg('{"open":"09:00","close":"21:00"}'::jsonb) from generate_series(1,7)),'slot_step_minutes',30,'booking_window_days',60,'fully_booked',false,'open_days','[]'::jsonb) where id=1;
insert into salon.site_services(id,category,name,duration,price) values ('fixture-mani','Μανικιούρ','Fixture',60,10);
insert into salon.site_staff(id,slug,name,email,is_admin,listed,hours,service_ids) select id,id,id,id||'@fixture.invalid',id='fixture-owner',id='fixture-a','[null,null,null,null,null,null,null]'::jsonb,array['fixture-mani'] from unnest(array['fixture-a','fixture-owner']) id;
insert into salon.site_staff(id,slug,name,email,is_admin,listed,hours,service_ids) values('fixture-weekly','fixture-weekly','Fixture Weekly','fixture-weekly@fixture.invalid',false,true,(select jsonb_agg('{"open":"09:00","close":"17:00"}'::jsonb) from generate_series(1,7)),array['fixture-mani']);
insert into salon.site_tryon_config(id,secret_hash) values(1,encode(sha256(convert_to('test-fixture-only','UTF8')),'hex')) on conflict(id) do update set secret_hash=excluded.secret_hash;
insert into salon.site_wa_admins(phone,staff_id) values('300000000099','fixture-owner');
insert into salon_private.dot_staff_date_hours(staff_id,day,hours) select 'fixture-a',((now() at time zone 'Europe/Athens')::date)+i,h::jsonb from (values (1,'{"open":"09:00","close":"10:00"}'),(2,'null'),(3,'{"open":"09:00","close":"10:00"}'),(4,'{"open":"09:00","close":"09:30"}')) t(i,h);
do $test$
declare d date:=(now() at time zone 'Europe/Athens')::date+1; v jsonb; x text[]; bid uuid:=gen_random_uuid(); z text:=repeat('1',32);
begin
 if has_function_privilege('anon','salon.site_staff_day_hours(text,date)','execute') then raise exception 'raw private hours executable';end if;
 -- A block exercises occupied time and never creates a real customer appointment or external message.
 insert into salon.site_bookings(id,staff_id,service_ids,service_names,starts_at,ends_at,customer_name,customer_phone,kind,price,manage_token) values(bid,'fixture-a',array['fixture-mani'],'Fixture',((d+2)+time '09:00') at time zone 'Europe/Athens',((d+2)+time '10:00') at time zone 'Europe/Athens','Fixture block','0000000000','block',0,z);
 select array_agg(status order by day) into x from salon.site_date_available_starts_v2(array['fixture-mani'],'fixture-a',d,4);
 if x is distinct from array['free','closed','full','unavailable'] then raise exception 'date states %',x;end if;
 v:=salon.site_wa_tool('test-fixture-only','300000000099','schedule',jsonb_build_object('from',d,'staff','fixture-a'));
 if jsonb_array_length(v->'team')<>1 or (v#>>'{team,0,hours,open}') is distinct from '09:00' or (v#>'{team,0,free}') is distinct from '[["09:00","10:00"]]'::jsonb or v->'free_intervals_are_not_service_slots' is distinct from 'true'::jsonb then raise exception 'WA open mismatch %',v;end if;
 v:=salon.site_wa_tool('test-fixture-only','300000000099','schedule',jsonb_build_object('from',(d+1),'staff','fixture-a'));
 if v->'team' is distinct from '[]'::jsonb then raise exception 'WA closed mismatch %',v;end if;
 v:=salon.site_wa_tool('test-fixture-only','300000000099','schedule',jsonb_build_object('from',(d+2),'staff','fixture-a'));
 if (v#>'{team,0,free}') is distinct from '[]'::jsonb then raise exception 'WA occupied mismatch %',v;end if;
 v:=salon.site_wa_tool('fixture-wrong','300000000099','schedule',jsonb_build_object('from',d));if v->>'error' is distinct from 'unauthorized' then raise exception 'WA actor check';end if;
 v:=salon.site_wa_tool('test-fixture-only','300000000098','schedule',jsonb_build_object('from',d));if v->>'error' is distinct from 'not_admin' then raise exception 'WA pairing check';end if;
 -- Staff date override cannot bypass a narrower shop schedule.
 update salon.site_settings set data=jsonb_set(data,array['hours',extract(dow from d)::text],'{"open":"09:30","close":"10:00"}'::jsonb) where id=1;
 v:=salon.site_wa_tool('test-fixture-only','300000000099','schedule',jsonb_build_object('from',d,'staff','fixture-a'));
 if (v#>'{team,0,free}') is distinct from '[["09:30","10:00"]]'::jsonb then raise exception 'WA shop/shift intersection %',v;end if;
 -- A closed shop with an individually opened staff day must show no free interval.
 update salon.site_settings set data=jsonb_set(data,array['hours',extract(dow from d)::text],'null'::jsonb) where id=1;
 v:=salon.site_wa_tool('test-fixture-only','300000000099','schedule',jsonb_build_object('from',d,'staff','fixture-a'));
 if v->>'online_day_status' is distinct from 'closed' or (v#>'{team,0,free}') is distinct from '[]'::jsonb then raise exception 'WA shop closure mismatch %',v;end if;
 update salon.site_settings set data=jsonb_set(data,array['hours',extract(dow from d)::text],'{"open":"09:00","close":"21:00"}'::jsonb)||'{"fully_booked":true,"open_days":[]}'::jsonb where id=1;
 select array_agg(status order by day) into x from salon.site_date_available_starts_v2(array['fixture-mani'],'fixture-a',d,1);
 if x is distinct from array['full'] then raise exception 'public closure %',x;end if;
 v:=salon.site_wa_tool('test-fixture-only','300000000099','schedule',jsonb_build_object('from',d,'staff','fixture-a'));
 if v->>'online_day_status' is distinct from 'fully_booked' or (v#>'{team,0,free}') is distinct from '[]'::jsonb then raise exception 'WA storefront %',v;end if;
end $test$;
update salon.site_settings set data=data||'{"fully_booked":false}'::jsonb where id=1;
-- Existing staff can see the selected-day roster of a listed colleague even when private-table RLS exposes only their own row.
set local role authenticated;
select set_config('request.jwt.claims','{"email":"fixture-a@fixture.invalid"}',true);
do $staff$
declare d date:=(now() at time zone 'Europe/Athens')::date+5; h jsonb; book_id uuid;
begin
 if not salon.site_is_staff() or salon.site_is_admin() then raise exception 'fixture must be ordinary staff';end if;
 if exists(select from salon.site_staff where id='fixture-weekly') then raise exception 'staff RLS widened';end if;
 if (select hours from salon.site_staff_public where id='fixture-weekly') is distinct from '[null,null,null,null,null,null,null]'::jsonb then raise exception 'public roster leak';end if;
 select hours into h from salon.site_desk_date_hours(d) where staff_id='fixture-weekly';
 if h is distinct from '{"open":"09:00","close":"17:00"}'::jsonb then raise exception 'weekly roster lost for staff %',h;end if;
 select id into book_id from salon.site_book(array['fixture-mani'],'fixture-weekly',(d+time '10:00') at time zone 'Europe/Athens','StaffSingle','0000000000','','');
 if book_id is null then raise exception 'legacy staff manual creation failed';end if;
end $staff$;
select set_config('request.jwt.claims','{"email":"fixture-owner@fixture.invalid"}',true);
do $admin$ declare d date:=(now() at time zone 'Europe/Athens')::date+5; book_id uuid; begin
 if not salon.site_is_admin() then raise exception 'expected admin'; end if;
 select id into book_id from salon.site_book(array['fixture-mani'],'fixture-weekly',(d+time '11:00') at time zone 'Europe/Athens','AdminSingle','0000000000','','');
 if book_id is null then raise exception 'legacy admin single-name placeholder booking failed';end if;
end $admin$;
select set_config('request.jwt.claims','{"email":"not-staff@fixture.invalid"}',true);
do $$begin begin perform salon.site_desk_date_hours(current_date);raise exception 'unexpected access';exception when raise_exception then if sqlerrm<>'not_staff' then raise;end if;end;end$$;
reset role;
rollback;
