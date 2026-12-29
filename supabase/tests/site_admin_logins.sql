\set ON_ERROR_STOP on
begin;
insert into salon.site_staff (id, slug, name, email, is_admin, listed, login_only) values ('t-login', 't-login', 'Login', 'Login@Example.com', true, false, true), ('t-both', 't-both', 'Both', 'both@example.com', true, true, false);
do $$
declare v text;
begin
  assert not exists (select 1 from salon.site_staff_public where id = 't-login') and exists (select 1 from salon.site_staff_public where id = 't-both'), 'public list';
  assert not exists (select 1 from salon.site_staff_profile('t-login')) and exists (select 1 from salon.site_staff_profile('t-both')), 'public page';
  begin update salon.site_staff set listed = true where id = 't-login'; raise exception 'must fail'; exception when check_violation then null; end;
  assert salon.site_admin_code_start(' login@example.com ') = 'login@example.com', 'on the team';
  assert salon.site_admin_code_start('login@example.com') is null, 'too soon';
  assert salon.site_admin_code_start('nobody@example.com') is null and not exists (select 1 from salon_private.site_code_sends where email like 'nobody%'), 'not on the team';
  update salon_private.site_code_sends set at = now() - interval '2 minutes';
  insert into salon_private.site_code_sends select 'login@example.com', now() - interval '3 minutes' from generate_series(1, 5);
  assert salon.site_admin_code_start('login@example.com') is null, 'six an hour';
  assert salon.site_admin_code_start('both@example.com') is not null, 'others are not held up';
  assert not has_function_privilege('anon', 'salon.site_admin_code_start(text)', 'execute') and not has_function_privilege('authenticated', 'salon.site_admin_code_mail(text,text)', 'execute')
    and has_function_privilege('service_role', 'salon.site_admin_code_mail(text,text)', 'execute'), 'rights';
  begin perform salon.site_admin_code_mail('nobody@example.com', '12345678'); raise exception 'must fail'; exception when raise_exception then assert sqlerrm <> 'must fail'; end;
  perform set_config('request.jwt.claims', '{"email":"login@example.com","role":"authenticated"}', true);
  assert salon.site_is_admin() and not (select (salon.site_push_state() ->> 'allowed')::boolean), 'admin, and the bell stays with the owner';
end $$;
\echo PASS site_admin_logins
rollback;
