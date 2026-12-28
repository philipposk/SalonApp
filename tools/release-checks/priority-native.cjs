const fs=require('node:fs'),path=require('node:path'),A=require('node:assert/strict'),{Client}=require('pg');
const [port,dir,user,repo]=process.argv.slice(2);
if(!/^\/tmp\/emily-extra-test\.[\w]+\/db$/.test(dir))throw Error('fresh loopback fixture required');
const connect=async()=>{const c=new Client({host:'127.0.0.1',port:Number(port),database:'postgres',user,password:fs.readFileSync(path.join(path.dirname(dir),'password'),'utf8').trim(),statement_timeout:9000});await c.connect();return c};
(async()=>{let db=await connect(),a=await connect(),b=await connect();let n=0;const eq=(x,y)=>{A.deepEqual(x,y);n++};const fail=async(p,re)=>{await A.rejects(p,re);n++};
try{
 eq((await db.query("select current_setting('data_directory') dir,to_regnamespace('salon') is null fresh")).rows[0],{dir,fresh:true});
 await db.query(fs.readFileSync(path.join(__dirname,'platform-stubs.sql'),'utf8'));
 const migrations=path.join(repo,'supabase/migrations'),feature='20261228210400_named_priority_new_booking.sql';
 for(const f of fs.readdirSync(migrations).filter(f=>f.endsWith('.sql')&&f<feature).sort())await db.query(fs.readFileSync(path.join(migrations,f),'utf8'));
 // Match the observed number of live confirmed rows using synthetic data only. Install the
 // additive migration onto an occupied calendar, not just a blank database.
 await db.query(`update salon.site_settings set data=data||'{"mail":{"client":false,"salon":false}}'::jsonb where id=1;
 insert into salon.site_services(id,category,name,duration,price) values('p-scale-service','Fixture','Synthetic legacy service',30,20);
 insert into salon.site_staff(id,slug,name,email,listed,sort,hours) values('p-scale','p-scale','Synthetic legacy staff','scale@fixture.invalid',false,999,'[null,null,null,null,null,null,null]'::jsonb);
 insert into salon.site_bookings(staff_id,service_ids,service_names,starts_at,ends_at,customer_name,customer_phone,kind,price,manage_token)
 select 'p-scale',array['p-scale-service'],'Synthetic legacy service',
 now()+interval '2 days'+make_interval(mins=>30*i),now()+interval '2 days'+make_interval(mins=>30*(i+1)),
 'Synthetic legacy booking','0000000000','booking',20,replace(gen_random_uuid()::text,'-','') from generate_series(1,269)i;`);
 const scaleSnapshot=async()=>(await db.query("select jsonb_agg(to_jsonb(b)-'assignment_flexible' order by id) r from salon.site_bookings b where staff_id='p-scale'")).rows[0].r;
 const beforeScale=await scaleSnapshot();eq(beforeScale.length,269);
 await db.query(fs.readFileSync(path.join(migrations,feature),'utf8'));
 eq(await scaleSnapshot(),beforeScale);
 eq((await db.query("select count(*)::int n from salon.site_bookings where staff_id='p-scale' and assignment_flexible")).rows[0].n,0);

 // The exact recovered live worker and guard must remain unchanged.
 eq((await db.query("select md5(prosrc) h from pg_proc where oid='salon_private.site_mail_flush()'::regprocedure")).rows[0].h,'f1990b564ddf590d5a8c7babdfe42ec7');
 eq((await db.query("select md5(prosrc) h from pg_proc where oid='salon.site_bookings_guard()'::regprocedure")).rows[0].h,'f1e813f9edd96e4534ce4328a8c7d6f1');
 await db.query(`update salon.site_staff set active=false;
 update salon.site_settings set data=data||jsonb_build_object('mail','{"client":true,"salon":false}'::jsonb,'verify_email',false,'hours',(select jsonb_agg('{"open":"09:00","close":"21:00"}'::jsonb) from generate_series(1,7)),'slot_step_minutes',30,'booking_window_days',60,'fully_booked',false) where id=1;
 insert into salon.site_services(id,category,name,duration,price) values('p-hour','Μανικιούρ','Fixture hour',60,20),('p-half','Μανικιούρ','Fixture half',30,10);
 insert into salon.site_staff(id,slug,name,email,is_admin,listed,sort,hours,service_ids) select id,id,id,id||'@fixture.invalid',id='p-owner',id<>'p-owner',ord,(select data->'hours' from salon.site_settings where id=1),array['p-hour','p-half'] from (values('p-a',1),('p-b',2),('p-owner',3)) z(id,ord);`);
 await a.query("set role anon;set request.jwt.claims='{\"role\":\"anon\"}'");
 await b.query("set role anon;set request.jwt.claims='{\"role\":\"anon\"}'");
 let i=0;const day=d=>"(now() at time zone 'Europe/Athens')::date + "+d,t=(d,tm)=>"(("+day(d)+")+time '"+tm+"') at time zone 'Europe/Athens'";
 const book=async(d,staff,mode,tm='10:00',ids=['p-hour'],c=a,phone='691340'+String(7000+ ++i))=>{
  const q=mode==='legacy'?'salon.site_book($1,$2,'+t(d,tm)+',$3,$4,$5,$6)':'salon.site_book_priority($1,$2,'+t(d,tm)+',$3,$4,$5,$6,$7)';
  const par=[ids,staff,'Fixture '+phone,phone,'booking-'+phone+'@fixture.invalid',''];if(mode!=='legacy')par.push(mode);
  return (await c.query('select * from '+q,par)).rows[0]
 };
 const row=async(id)=>(await db.query('select to_jsonb(b) r from salon.site_bookings b where id=$1',[id])).rows[0].r;
 const exact=async(id,old,staff)=>eq(await row(id),{...old,staff_id:staff});
 const gate=async(v)=>db.query('update salon_private.dot_priority_gate set enabled=$1 where id',[v]);
 const preview=async(d,c=a)=>(await c.query('select to_char(starts_at at time zone \'Europe/Athens\',\'HH24:MI\') t from salon.site_named_priority_starts(array[\'p-half\'],\'p-a\','+day(d)+',1)')).rows.map(x=>x.t);
 eq((await a.query('select salon.site_priority_enabled() r')).rows[0].r,false);
 await fail(book(1,null,'flexible'),/priority_disabled/);
 const legacy=await book(2,'p-a','legacy');eq((await row(legacy.id)).assignment_flexible,false);
 await gate(true);eq(await preview(2),[]);await fail(book(2,'p-a','named'),/slot_taken/);
 const flex=await book(3,null,'flexible');eq(flex.staff_id,'p-a');eq(flex.assignment_flexible,true);const old=await row(flex.id);
 eq(await preview(3),['10:00','10:30']);
 eq((await a.query('select status from salon.site_priority_date_available_starts_v2(array[\'p-half\'],\'p-a\','+day(3)+',1)')).rows[0].status,'free');
 const visits=(await a.query('select staff_id,staff_name from salon.site_customer_visit($1,$2)',[flex.id,flex.token])).rows[0];eq(visits.staff_id,'any');eq(visits.staff_name,'Any technician / Χωρίς προτίμηση');
 const mails=(await db.query("select html from salon.site_mail where booking_id=$1 and kind in ('confirm','r24','r2')",[flex.id])).rows;A.ok(mails.length>0&&mails.every(x=>x.html.includes('χωρίς προτίμηση τεχνίτριας')));n++;
 const mailBefore=(await db.query('select to_jsonb(m) r from salon.site_mail m where booking_id=$1 order by id',[flex.id])).rows;
 const named=await book(3,'p-a','named','10:00',['p-half']);eq(named.staff_id,'p-a');eq(named.assignment_flexible,false);await exact(flex.id,old,'p-b');
 eq((await db.query('select to_jsonb(m) r from salon.site_mail m where booking_id=$1 order by id',[flex.id])).rows,mailBefore);
 eq((await db.query('select count(*)::int n from salon_private.dot_priority_events where booking_id=$1',[flex.id])).rows[0].n,1);
 eq((await db.query('select count(*)::int n from salon_private.dot_priority_notices')).rows[0].n,3);
 await fail(a.query('select * from salon.site_assignment_notices()'),/permission denied/);
 await a.query("reset role;set role authenticated;set request.jwt.claims='{\"email\":\"p-a@fixture.invalid\"}'");
 const seen=(await a.query('select * from salon.site_assignment_notices()')).rows;
 eq(seen.length,1);eq(seen[0].direction,'released');eq(Object.keys(seen[0]).sort(),['changed_at','direction','event_id','starts_at']);
 eq((await a.query('select salon.site_ack_assignment_notice($1) r',[seen[0].event_id])).rows[0].r,true);
 eq((await a.query('select * from salon.site_assignment_notices()')).rows.length,0);
 await a.query("reset role;set role authenticated;set request.jwt.claims='{\"email\":\"p-b@fixture.invalid\"}'");
 eq((await a.query('select * from salon.site_assignment_notices()')).rows[0].direction,'received');
 await a.query("reset role;set role anon;set request.jwt.claims='{\"role\":\"anon\"}'");
 const afterMove=(await a.query('select staff_id,staff_name from salon.site_customer_visit($1,$2)',[flex.id,flex.token])).rows[0];
 eq(afterMove,visits);

 // Entire original hour must fit, even when requested half-hour would fit.
 const f4=await book(4,null,'flexible');const r4=await row(f4.id);
 await db.query("insert into salon_private.dot_staff_date_hours(staff_id,day,hours) values('p-b',"+day(4)+",'{\"open\":\"09:00\",\"close\":\"10:30\"}')");
 eq(await preview(4),[]);await fail(book(4,'p-a','named','10:00',['p-half']),/slot_taken/);await exact(f4.id,r4,'p-a');
 const f5=await book(5,null,'flexible');const r5=await row(f5.id);
 await db.query("update salon.site_staff set service_ids=array['p-half'] where id='p-b'");eq(await preview(5),[]);await fail(book(5,'p-a','named','10:00',['p-half']),/slot_taken/);await exact(f5.id,r5,'p-a');await db.query("update salon.site_staff set service_ids=array['p-half','p-hour'] where id='p-b'");
 const f6=await book(6,null,'flexible');await book(6,'p-b','legacy','10:30',['p-half']);eq(await preview(6),[]);await fail(book(6,'p-a','named','10:00',['p-half']),/slot_taken/);
 const f7=await book(7,null,'flexible');const r7=await row(f7.id);
 // Concurrent claims: exactly one succeeds, exactly one old appointment moves.
 const claims=await Promise.allSettled([book(7,'p-a','named','10:00',['p-half'],a),book(7,'p-a','named','10:00',['p-half'],b)]);
 eq(claims.filter(x=>x.status==='fulfilled').length,1);eq(claims.filter(x=>x.status==='rejected'&&String(x.reason).includes('slot_taken')).length,1);await exact(f7.id,r7,'p-b');
 const f8=await book(8,null,'flexible');const r8=await row(f8.id);
 // Failed final validation (public fully booked setting) never leaves a displacement.
 await db.query("update salon.site_settings set data=data||'{\"fully_booked\":true,\"open_days\":[]}'::jsonb");eq(await preview(8),[]);await fail(book(8,'p-a','named','10:00',['p-half']),/fully_booked/);await exact(f8.id,r8,'p-a');await db.query("update salon.site_settings set data=data||'{\"fully_booked\":false}'::jsonb");
 // Preserve routine suppression behavior: direct queue fixture, no real provider.
 await db.query("update salon.site_settings set data=jsonb_set(data,'{mail,salon}','true'::jsonb); update salon.site_bookings set flags='{}' where id='"+f8.id+"'; select salon_private.site_mail_queue(b,'new') from salon.site_bookings b where b.id='"+f8.id+"'");
 eq((await db.query("select count(*)::int n from salon.site_mail where booking_id=$1 and kind='salon_new'",[f8.id])).rows[0].n,0);
 await db.query("update salon.site_settings set data=jsonb_set(data,'{mail,salon}','false'::jsonb)");
 eq((await db.query("select count(*)::int n from salon.site_bookings x join salon.site_bookings y on x.id<y.id and x.staff_id=y.staff_id and x.status='confirmed' and y.status='confirmed' and tstzrange(x.starts_at,x.ends_at)&&tstzrange(y.starts_at,y.ends_at)")).rows[0].n,0);
 const f9=await book(9,null,'flexible');const r9=await row(f9.id);
 await db.query("insert into salon.site_mail(booking_id,kind,to_email,subject,html,send_after) values($1,'salon_new','fixture@fixture.invalid','Flagged fixture (έλεγχος)','Named staff',now()+interval '1 hour')",[f9.id]);
 eq(await preview(9),[]);await fail(book(9,'p-a','named','10:00',['p-half']),/slot_taken/);await exact(f9.id,r9,'p-a');
 const f10=await book(10,null,'flexible');const r10=await row(f10.id);
 await a.query("reset role;set role authenticated;set request.jwt.claims='{\"email\":\"p-owner@fixture.invalid\"}'");
 const rev=(await db.query('select xmin::text rev from salon.site_bookings where id=$1',[f10.id])).rows[0].rev;
 await a.query("select salon.site_admin_edit_booking($1,$2,'p-a',"+day(10)+",time '10:00',array['p-hour'],$3,$4,'Fixture note',$5,false,20,60)",[f10.id,rev,r10.customer_name,r10.customer_phone,r10.customer_email]);
 eq((await row(f10.id)).assignment_flexible,false);
 await a.query("reset role;set role anon;set request.jwt.claims='{\"role\":\"anon\"}'");
 eq(await preview(10),[]);await fail(book(10,'p-a','named','10:00',['p-half']),/slot_taken/);
 eq((await db.query("select has_column_privilege('authenticated','salon.site_bookings','assignment_flexible','UPDATE') r")).rows[0].r,false);
 await gate(false);eq(await preview(8),[]);await fail(book(8,'p-a','named'),/priority_disabled/);
 eq(await scaleSnapshot(),beforeScale);
 console.log('PASS',n,'focused PR83 exact-hotfix native assertions, one concurrent winner, old rows/mail immutable, zero overlaps, gate OFF');
}finally{await Promise.all([db.end(),a.end(),b.end()])}
})().catch(e=>{console.error(e.message,e.code,e.where);process.exitCode=1});
