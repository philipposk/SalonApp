\set ON_ERROR_STOP on
begin;
set local search_path = salon, public, extensions;
update site_tryon_config set secret_hash = encode(sha256(convert_to('s3cret', 'UTF8')), 'hex');
insert into site_tryon_config (secret_hash) select encode(sha256(convert_to('s3cret', 'UTF8')), 'hex') where not exists (select 1 from site_tryon_config);
insert into site_staff (id, slug, name, is_admin, listed, login_only, sees_money) values ('t-all', 't-all', 'All', true, false, true, true), ('t-less', 't-less', 'Less', true, false, true, false);
insert into site_wa_admins (phone, staff_id) values ('306900000001', 't-all'), ('306900000002', 't-less');
alter table site_bookings disable trigger user;
insert into site_bookings (staff_id, service_ids, service_names, starts_at, ends_at, customer_name, customer_phone, status, price, discount) values ('t-all', '{x}', 'x', now() + interval '1 hour', now() + interval '2 hours', 'Zed Money', '6912345678', 'confirmed', 987, 13);
insert into auth.users (id, email) values ('00000000-0000-4000-8000-00000000abcd', 'zed@example.com');
insert into site_members (id, name, email, phone) values ('00000000-0000-4000-8000-00000000abcd', 'Zed Money', 'zed@example.com', '6912345678');
insert into site_ledger (member_id, kind, delta, reason) select id, 'credit', 654, 'topup' from site_members where email = 'zed@example.com';
insert into site_orders (items, total, customer_name, customer_phone) values ('[{"id":"p","name":"Oil","price":321,"qty":1}]', 321, 'Zed Money', '6912345678');
do $$
declare n text; a jsonb := jsonb_build_object('query', 'Zed', 'sort', 'spent', 'to', (current_date + 2)::text); r text; f text;
begin
  foreach n in array array['bookings', 'stats', 'clients', 'client', 'club', 'shop', 'schedule'] loop
    f := salon.site_wa_tool('s3cret', '306900000001', n, a)::text; r := salon.site_wa_tool('s3cret', '306900000002', n, a)::text;
    -- random ids can hold these digits by chance
    f := regexp_replace(f, '[0-9a-f]{8}-[0-9a-f-]{27}', '', 'g'); r := regexp_replace(r, '[0-9a-f]{8}-[0-9a-f-]{27}', '', 'g');
    assert n = 'schedule' or f ~ '(987|974|654|321)', n || ' full: ' || f;
    assert r !~ '(987|974|654|321|13\M.*discount)' and r ~ 'no_money', n || ' less: ' || r;
    assert f !~ 'no_money', n;
  end loop;
  assert salon.site_wa_tool('s3cret', '306900000002', 'bookings', a) ->> 'total' = '1', 'the bookings themselves are there';
  assert salon.site_wa_tool('s3cret', '306900000002', 'catalog') -> 'services' -> 0 ? 'price', 'list prices are public';
  assert salon.site_wa_tool('wrong', '306900000002', 'stats') ->> 'error' = 'unauthorized' and salon.site_wa_tool('s3cret', '306900000009', 'stats') ->> 'error' = 'not_admin', 'refused';
  assert salon_private.site_report_hide('306900000002') ? 'money' and not salon_private.site_report_hide('306900000001') ? 'money', 'briefs';
  perform salon.site_report_mine('s3cret', '306900000002', '{"hide":[]}');
  assert salon.site_report_read('s3cret', '306900000002', 'morning') -> 'hide' ? 'money', 'the phone cannot bring it back';
  assert not has_function_privilege('anon', 'salon_private.site_wa_tool_all(text,text,text,jsonb)', 'execute') and has_function_privilege('anon', 'salon.site_wa_tool(text,text,text,jsonb)', 'execute'), 'rights';
end $$;
\echo PASS site_no_money
rollback;
