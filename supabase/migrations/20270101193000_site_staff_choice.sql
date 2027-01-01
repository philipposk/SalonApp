-- Remember, quietly, whether a booking was made with a technician by name or with "whoever is available".
-- Nothing reads it yet and nothing looks different. Filippos, Jan 1 2027: bookings are not moved between
-- technicians for now; if days fill up, only the 'any' ones could be.
--   named     the client picked the technician
--   any       the client picked "whoever is available"
--   team_any  someone at the salon left "anyone free"; the client may not have been asked
--   null      unknown: bookings before this change, and a technician picked by the salon
alter table salon.site_bookings add column if not exists staff_choice text
  constraint site_bookings_staff_choice_check check (staff_choice in ('named', 'any', 'team_any'));
comment on column salon.site_bookings.staff_choice is 'Who chose the technician: named, any, team_any, or null = unknown';

do $$
declare d text; f text; t text;
begin
  -- site_book: every booking by a client (site, app, AI links, WhatsApp) and most by the salon end here.
  d := pg_get_functiondef('salon.site_book(text[],text,timestamptz,text,text,text,text)'::regprocedure);
  if position('staff_choice' in d) = 0 then
    f := 'customer_email, notes, price)'; t := 'nullif(trim(p_notes), ''''), v_price)';
    if length(d) - length(replace(d, f, '')) <> length(f) or length(d) - length(replace(d, t, '')) <> length(t) then raise exception 'site_book is not the version this change was written for'; end if;
    d := replace(d, f, 'customer_email, notes, price, staff_choice)');
    d := replace(d, t, 'nullif(trim(p_notes), ''''), v_price,
        case coalesce(current_setting(''salon.staff_choice'', true), '''') when '''' then -- set only while site_reschedule keeps the same technician
          case when p_staff_id is null then case when site_is_staff() then ''team_any'' else ''any'' end when not site_is_staff() then ''named'' end
        when ''unknown'' then null else current_setting(''salon.staff_choice'', true) end)');
    execute d;
  end if;

  -- site_reschedule: the page sends the technician the booking already has, which is not a new choice.
  d := pg_get_functiondef('salon.site_reschedule(uuid,text,text,timestamptz)'::regprocedure);
  if position('staff_choice' in d) = 0 then
    f := '  return query select * from site_book(v_old.service_ids, p_staff_id, p_starts_at, v_old.customer_name, v_old.customer_phone, v_old.customer_email, v_old.notes);';
    if length(d) - length(replace(d, f, '')) <> length(f) then raise exception 'site_reschedule is not the version this change was written for'; end if;
    d := replace(d, f, '  perform set_config(''salon.staff_choice'', case when p_staff_id = v_old.staff_id then coalesce(v_old.staff_choice, ''unknown'') else '''' end, true);
' || f || '
  perform set_config(''salon.staff_choice'', '''', true);');
    execute d;
  end if;
end $$;
