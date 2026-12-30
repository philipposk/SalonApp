-- Run on a scratch database with all migrations and the platform stubs. Stops at the first failure.
\set ON_ERROR_STOP 1
delete from vault.decrypted_secrets;
insert into vault.decrypted_secrets (name, decrypted_secret) values ('resend_api_key', 'k');
insert into salon_private.site_service_to (email) values ('owner@example.com');
insert into salon.site_services (id, name, price, duration, active) select 'watch-test', 'x', 1, 30, true where not exists (select 1 from salon.site_services where active);
create function pg_temp.st() returns salon_private.site_services language sql as $$ select * from salon_private.site_services where id = 'site' $$;
create function pg_temp.notes() returns text language sql as $$ select string_agg(kind, ', ' order by id) from salon_private.site_service_notes where service = 'site' $$;
create function pg_temp.answer(p_code int, p_body text) returns void language sql as $$ insert into net._http_response (id, status_code, content) select request_id, p_code, p_body from salon_private.site_services where id = 'site' $$;
create function pg_temp.round(p_code int, p_body text) returns void language plpgsql as $$ begin
  perform pg_temp.answer(p_code, p_body); update salon_private.site_services set fail_from = fail_from - interval '6 minutes', down_told_at = down_told_at - interval '6 minutes' where id = 'site';
  perform salon_private.site_watch(); perform salon_private.site_service_tick(); end $$;
do $$
declare good text := '{"online_booking":"open"}'; x record;
begin
  perform salon_private.site_watch();
  assert (select count(*) from net.calls where url like '%/api/availability' and params ? 'service') = 1, 'asks the site';
  perform salon_private.site_watch(); assert (pg_temp.st()).fails = 0, 'no answer yet is not a failure';
  perform pg_temp.round(200, good); perform pg_temp.round(200, '{"online_booking":"unavailable"}'); perform pg_temp.round(200, '{"salon":{},"services":[]}');
  assert (pg_temp.st()).fails = 0;
  -- one bad answer is not worth a word
  perform pg_temp.round(503, '{}'); perform pg_temp.round(200, good); assert pg_temp.notes() is null and (pg_temp.st()).fails = 0;
  -- opens but can't read the data, no answer at all, an error page: down
  perform pg_temp.round(503, '{"error":"Free times can''t be read right now."}'); perform pg_temp.round(null, null); assert pg_temp.notes() is null, 'not yet';
  perform pg_temp.round(500, 'x'); assert pg_temp.notes() = 'down', pg_temp.notes();
  select * into x from salon_private.site_service_notes where service = 'site';
  assert x.subject = 'Η σελίδα: σταμάτησε' and x.body like '%ραντεβού online%emilynailbar.gr', x.subject || x.body;
  assert (select count(*) from net.calls where url like '%resend%' and body #>> '{to,0}' = 'owner@example.com') = 1, 'one email';
  perform pg_temp.round(500, 'x'); assert pg_temp.notes() = 'down', 'told once';
  perform pg_temp.round(200, good); assert pg_temp.notes() like '%ok' and not (pg_temp.st()).down, pg_temp.notes();
  -- down again two hours later is told again
  update salon_private.site_services set down_told_at = now() - interval '2 hours' where id = 'site';
  for i in 1..4 loop perform pg_temp.round(500, 'x'); end loop;
  assert pg_temp.notes() like '%ok, down', pg_temp.notes();
  -- no service on sale: the site is still asked
  update salon.site_services set active = false; truncate net.calls; perform salon_private.site_watch();
  assert (select params = '{}' from net.calls where url like '%/api/availability'), 'still asked';
  assert not has_function_privilege('anon', 'salon_private.site_watch()', 'execute') and not has_function_privilege('authenticated', 'salon_private.site_watch()', 'execute');
end $$;
