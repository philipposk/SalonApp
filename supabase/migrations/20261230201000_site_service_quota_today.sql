-- Resend's daily quota starts again at midnight UTC: a send it refused on an earlier day says nothing about today.
-- (A refused email waits an hour before the next try, so one refused today is due after 01:00 UTC at the earliest.)
do $do$
declare d text := pg_get_functiondef('salon_private.site_service_check()'::regprocedure);
  a text := $a$(x.sent_at is null or x.status = 429) and x.created_at > now() - interval '2 days')$a$;
  b text := $b$case when x.sent_at is null then x.send_after >= date_trunc('day', now(), 'UTC') + interval '1 hour' else x.status = 429 and x.sent_at >= date_trunc('day', now(), 'UTC') end)$b$;
begin
  if position(b in d) > 0 then return; end if;
  if position(a in d) = 0 then raise exception 'site_service_check is not the version this changes'; end if;
  execute replace(d, a, b);
end $do$;
update salon_private.site_services set down = false, fails = 0, fail_from = null, told = 'ok', down_told_at = null where id = 'email' and value = 0;
