-- An add-on such as French / ombré can take no extra time: 0 minutes is allowed (the smallest was 5).
-- A booking still needs some time: a zero-length one would sit on top of other bookings unnoticed,
-- because an empty time range never overlaps anything. So the two booking functions refuse a total of 0.
do $$
declare f regprocedure; d text; old text := 'if v_dur is null or v_found';
begin
  foreach f in array array['salon.site_book(text[],text,timestamptz,text,text,text,text)'::regprocedure, 'salon.site_admin_book(text[],text,timestamptz,text,text,text,text)'::regprocedure] loop
    d := pg_get_functiondef(f);
    continue when position('if coalesce(v_dur, 0) <= 0 or v_found' in d) > 0;
    if length(d) - length(replace(d, old, '')) <> length(old) then raise exception '% is not the version this change was written for', f; end if;
    execute replace(d, old, 'if coalesce(v_dur, 0) <= 0 or v_found');
  end loop;
end $$;
alter table salon.site_services drop constraint site_services_duration_check, add constraint site_services_duration_check check (duration between 0 and 600);
update salon.site_services set duration = 0 where id = 'french-ombre';
