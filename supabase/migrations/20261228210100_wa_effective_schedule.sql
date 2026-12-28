-- One existing authenticated admin read changes. No change to pairing, recipients, booked appointments or schedule data.
begin;
do $$begin if (select md5(prosrc) from pg_proc where oid='salon.site_wa_tool(text,text,text,jsonb)'::regprocedure) is distinct from '4f0ae9b618f8d2e72e6e425caac3e7a8' then raise exception 'Unexpected WA reader: stop and reconcile'; end if;end$$;
create or replace function salon.site_wa_tool(p_secret text, p_phone text, p_name text, p_args jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = salon, public, extensions as $$
declare
  a jsonb := coalesce(p_args, '{}'::jsonb);
  v_today date := (now() at time zone 'Europe/Athens')::date;
  v_from date; v_to date; v_lo timestamptz; v_hi timestamptz;
  v_q text; v_qd text; v_limit int; v_group text; v_staff text; v_status text;
  r jsonb;
begin
  if not salon_private.site_wa_ok(p_secret) then return jsonb_build_object('error', 'unauthorized'); end if;
  if (salon_private.site_wa_staff(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'))).id is null then
    return jsonb_build_object('error', 'not_admin');
  end if;

  v_from := salon_private.site_wa_day(a ->> 'from', v_today);
  v_to := salon_private.site_wa_day(a ->> 'to', v_from);
  if v_to < v_from then v_to := v_from; end if;
  if v_to - v_from > 800 then v_to := v_from + 800; end if;
  v_lo := v_from::timestamp at time zone 'Europe/Athens';
  v_hi := (v_to + 1)::timestamp at time zone 'Europe/Athens';
  v_q := nullif(trim(coalesce(a ->> 'query', '')), '');
  v_qd := nullif(salon_private.site_wa_digits(v_q), '');
  if length(coalesce(v_qd, '')) < 4 then v_qd := null; end if;
  v_limit := least(greatest(coalesce((a ->> 'limit')::int, 30), 1), 200);
  v_staff := nullif(trim(coalesce(a ->> 'staff', '')), '');
  v_status := nullif(trim(coalesce(a ->> 'status', '')), '');

  if p_name = 'bookings' then
    -- Appointments in a date range, optionally for one team member, one status, or one client.
    select jsonb_build_object(
      'range', jsonb_build_array(v_from, v_to),
      'total', count(*),
      'rows', coalesce(jsonb_agg(row order by starts_at) filter (where rn <= v_limit), '[]'::jsonb),
      'truncated', count(*) > v_limit)
    into r from (
      select b.starts_at, row_number() over (order by b.starts_at) rn, jsonb_build_object(
        'id', b.id, 'when', salon_private.site_wa_local(b.starts_at), 'minutes', round(extract(epoch from b.ends_at - b.starts_at) / 60),
        'staff', s.name, 'services', b.service_names, 'client', b.customer_name, 'phone', b.customer_phone, 'email', b.customer_email,
        'price', b.price, 'discount', b.discount, 'to_pay', coalesce(b.price, 0) - coalesce(b.discount, 0), 'status', b.status,
        'client_note', left(b.notes, 300), 'flags', b.flags, 'member', b.member_id is not null, 'booked', salon_private.site_wa_local(b.created_at)) row
      from site_bookings b left join site_staff s on s.id = b.staff_id
      where b.starts_at >= v_lo and b.starts_at < v_hi
        and (v_staff is null or b.staff_id = v_staff or s.name ilike v_staff || '%')
        and (v_status is null or b.status = v_status)
        and (v_q is null or b.customer_name ilike '%' || v_q || '%' or b.customer_email ilike '%' || v_q || '%'
             or (v_qd is not null and salon_private.site_wa_digits(b.customer_phone) like '%' || v_qd || '%'))
    ) x;
    return r;

  elsif p_name = 'schedule' then
    -- One day: each working team member's hours, appointments and free gaps.
    select jsonb_build_object(
      'date', v_from, 'weekday', to_char(v_from, 'FMDay'),
      'salon_hours', (select data -> 'hours' -> extract(dow from v_from)::int from site_settings limit 1),
      'free_intervals_are_not_service_slots',true,
      'online_day_status',case when jsonb_typeof((select data->'hours'->extract(dow from v_from)::int from site_settings limit 1)) is distinct from 'object' then 'closed' else salon_private.site_online_day_ok((v_from+time '12:00') at time zone 'Europe/Athens') end,
      'team', coalesce(jsonb_agg(t order by sort), '[]'::jsonb)) into r
    from (
      select s.sort, jsonb_build_object(
        'staff_id', s.id, 'name', s.name, 'hours', salon.site_staff_day_hours(s.id,v_from),
        'appointments', coalesce((select jsonb_agg(jsonb_build_object('id', b.id, 'from', to_char(b.starts_at at time zone 'Europe/Athens', 'HH24:MI'),
            'to', to_char(b.ends_at at time zone 'Europe/Athens', 'HH24:MI'), 'client', b.customer_name, 'services', b.service_names, 'status', b.status) order by b.starts_at)
          from site_bookings b where b.staff_id = s.id and b.starts_at >= v_lo and b.starts_at < (v_from + 1)::timestamp at time zone 'Europe/Athens'), '[]'::jsonb),
        'free', (
          with source_hours as (select salon.site_staff_day_hours(s.id,v_from) staff,(select data->'hours'->extract(dow from v_from)::int from site_settings limit 1) shop),
          h as (select greatest((staff->>'open')::time,(shop->>'open')::time) o,least((staff->>'close')::time,(shop->>'close')::time) c from source_hours where jsonb_typeof(staff)='object' and jsonb_typeof(shop)='object'),
          busy as (select (b.starts_at at time zone 'Europe/Athens')::time bs, (b.ends_at at time zone 'Europe/Athens')::time be
                   from site_bookings b where b.staff_id = s.id and b.status in ('confirmed', 'done') and b.starts_at >= v_lo and b.starts_at < (v_from + 1)::timestamp at time zone 'Europe/Athens'),
          ord as (select greatest(bs, h.o) bs, least(be, h.c) be,
                         max(least(be, h.c)) over (order by bs, be rows between unbounded preceding and 1 preceding) pe
                  from busy, h where be > h.o and bs < h.c),
          gaps as (select coalesce(greatest(pe, h.o), h.o) g0, bs g1 from ord, h
                   union all select coalesce((select max(be) from ord), h.o), h.c from h)
          select coalesce(jsonb_agg(jsonb_build_array(to_char(g0, 'HH24:MI'), to_char(g1, 'HH24:MI')) order by g0), '[]'::jsonb)
          from gaps where g1 > g0 and salon_private.site_online_day_ok((v_from+time '12:00') at time zone 'Europe/Athens') is null
        )) t
      from site_staff s
      where s.active and (s.listed or exists (select 1 from site_bookings b where b.staff_id = s.id and b.starts_at >= v_lo and b.starts_at < (v_from + 1)::timestamp at time zone 'Europe/Athens'))
        and (jsonb_typeof(salon.site_staff_day_hours(s.id,v_from))='object'
           or exists(select 1 from site_bookings b where b.staff_id=s.id and b.starts_at>=v_lo and b.starts_at<(v_from+1)::timestamp at time zone 'Europe/Athens'))
        and (v_staff is null or s.id = v_staff or s.name ilike v_staff || '%')
    ) z;
    return r;

  elsif p_name = 'stats' then
    -- Counts and money for a date range, grouped by day/week/month/weekday/hour/staff/service/status.
    v_group := coalesce(nullif(a ->> 'group_by', ''), 'none');
    if v_group not in ('none', 'day', 'week', 'month', 'weekday', 'hour', 'staff', 'service', 'status') then v_group := 'none'; end if;
    with b as (
      select b.*, coalesce(b.price, 0) - coalesce(b.discount, 0) pay, s.name staff_name,
        (b.starts_at at time zone 'Europe/Athens') lt
      from site_bookings b left join site_staff s on s.id = b.staff_id
      where b.starts_at >= v_lo and b.starts_at < v_hi and (v_staff is null or b.staff_id = v_staff or s.name ilike v_staff || '%')
    ), keyed as (
      select case v_group
          when 'day' then to_char(lt, 'YYYY-MM-DD Dy') when 'week' then to_char(lt, 'IYYY-"W"IW')
          when 'month' then to_char(lt, 'YYYY-MM') when 'weekday' then to_char(lt, 'ID FMDay')
          when 'hour' then to_char(lt, 'HH24:00') when 'staff' then coalesce(staff_name, staff_id)
          when 'status' then status else 'all' end k, b.*
      from b where v_group <> 'service'
      union all
      select coalesce(sv.name, x.sid), b.*
      from b cross join lateral unnest(b.service_ids) x(sid) left join site_services sv on sv.id = x.sid where v_group = 'service'
    ), agg as (
      select k, jsonb_build_object('group', k,
        'appointments', count(*) filter (where status <> 'cancelled'),
        'done_or_past', count(*) filter (where status = 'done' or (status = 'confirmed' and ends_at < now())),
        'upcoming', count(*) filter (where status = 'confirmed' and starts_at >= now()),
        'cancelled', count(*) filter (where status = 'cancelled'),
        'no_show', count(*) filter (where status = 'no_show'),
        'revenue_earned', case when v_group = 'service' then null else coalesce(sum(pay) filter (where status = 'done' or (status = 'confirmed' and ends_at < now())), 0) end,
        'revenue_booked', case when v_group = 'service' then null else coalesce(sum(pay) filter (where status = 'confirmed' and starts_at >= now()), 0) end,
        'discounts', case when v_group = 'service' then null else sum(coalesce(discount, 0)) filter (where status <> 'cancelled') end,
        'unique_clients', count(distinct salon_private.site_wa_key(customer_phone, customer_email, id)) filter (where status <> 'cancelled'),
        'booked_minutes', coalesce(round(sum(extract(epoch from ends_at - starts_at) / 60) filter (where status <> 'cancelled')), 0)) j
      from keyed group by k
    )
    select jsonb_build_object('range', jsonb_build_array(v_from, v_to), 'group_by', v_group,
      'note', 'Appointments only: revenue = price minus discount; earned = done or already past; booked = still upcoming. Shop orders, gift cards and prepaid top-ups are not included (see shop and club). Service rows count each service in a booking.',
      'rows', coalesce(jsonb_agg(j order by k), '[]'::jsonb)) into r from agg;
    -- new clients in the range (first ever booking falls in it)
    r := r || jsonb_build_object('new_clients_salon_wide', (
      select count(*) from (select salon_private.site_wa_key(customer_phone, customer_email, id) c, min(starts_at) f
        from site_bookings where status <> 'cancelled' group by 1) n where f >= v_lo and f < v_hi));
    return r;

  elsif p_name = 'clients' then
    -- Clients (everyone who booked, joined with Emily Club members), searchable and sortable.
    with c as (
      select salon_private.site_wa_key(b.customer_phone, b.customer_email, b.id) ckey,
        array_agg(distinct lower(b.customer_email)) filter (where coalesce(b.customer_email, '') <> '') emails,
        (array_agg(b.customer_name order by b.created_at desc))[1] name, (array_agg(b.customer_phone order by b.created_at desc))[1] phone,
        (array_agg(b.customer_email order by b.created_at desc))[1] email,
        count(*) filter (where b.status = 'done' or (b.status = 'confirmed' and b.ends_at < now())) visits,
        count(*) filter (where b.status = 'cancelled') cancels, count(*) filter (where b.status = 'no_show') no_shows,
        sum(coalesce(b.price, 0) - coalesce(b.discount, 0)) filter (where b.status = 'done' or (b.status = 'confirmed' and b.ends_at < now())) spent,
        min(b.starts_at) filter (where b.status <> 'cancelled') first_visit,
        max(b.starts_at) filter (where b.status = 'done' or (b.status = 'confirmed' and b.ends_at < now())) last_visit,
        min(b.starts_at) filter (where b.status = 'confirmed' and b.starts_at >= now()) next_visit,
        (array_agg(b.member_id) filter (where b.member_id is not null))[1] member_id
      from site_bookings b group by 1
    ), m as (
      select c.* from c
      where (v_q is null or name ilike '%' || v_q || '%' or email ilike '%' || v_q || '%' or (v_qd is not null and ckey like '%' || v_qd || '%'))
        and (a ->> 'sort' is distinct from 'lapsed' or (last_visit < now() - make_interval(days => coalesce((a ->> 'days')::int, 60)) and next_visit is null))
    ), ranked as (
      select m.*, row_number() over (order by
          case a ->> 'sort' when 'spent' then -coalesce(spent, 0) when 'visits' then -visits else null end nulls last,
          case a ->> 'sort' when 'lapsed' then last_visit end asc nulls last,
          last_visit desc nulls last) rn, count(*) over () total
      from m
    ), page as (
      -- club details only for the rows returned
      select ranked.*, coalesce(member_id, (select mm.id from site_members mm
          where salon_private.site_wa_digits(mm.phone) = ranked.ckey or lower(mm.email) = any(coalesce(ranked.emails, '{}')) limit 1)) mid
      from ranked where rn <= v_limit
    )
    select jsonb_build_object('total', coalesce((select max(total) from ranked), 0), 'rows', coalesce(jsonb_agg(
        jsonb_build_object('name', name, 'phone', phone, 'email', email, 'visits', visits, 'cancels', cancels, 'no_shows', no_shows,
          'spent', coalesce(spent, 0), 'first', salon_private.site_wa_local(first_visit), 'last', salon_private.site_wa_local(last_visit),
          'next', salon_private.site_wa_local(next_visit), 'club_member', mid is not null,
          'credit', case when mid is not null then site_balance(mid, 'credit') end, 'stamps', case when mid is not null then site_balance(mid, 'stamp') end)
        order by rn), '[]'::jsonb)) into r from page;
    return r;

  elsif p_name = 'client' then
    -- One client's full picture: bookings, Emily Club card, ledger, plan, gift cards.
    if v_q is null then return jsonb_build_object('error', 'give a name, phone or email'); end if;
    with ids as (
      select distinct salon_private.site_wa_key(customer_phone, customer_email, id) ckey from site_bookings
      where customer_name ilike '%' || v_q || '%' or customer_email ilike '%' || v_q || '%' or (v_qd is not null and salon_private.site_wa_digits(customer_phone) like '%' || v_qd || '%')
      union
      select salon_private.site_wa_key(phone, email, id) from site_members
      where name ilike '%' || v_q || '%' or email ilike '%' || v_q || '%' or (v_qd is not null and salon_private.site_wa_digits(phone) like '%' || v_qd || '%')
    )
    select jsonb_build_object('matches', count(*), 'clients', coalesce(jsonb_agg(jsonb_build_object(
      'key', i.ckey,
      'bookings', (select jsonb_agg(jsonb_build_object('id', b.id, 'when', salon_private.site_wa_local(b.starts_at), 'staff', s.name, 'services', b.service_names,
          'name', b.customer_name, 'phone', b.customer_phone, 'email', b.customer_email,
          'to_pay', coalesce(b.price, 0) - coalesce(b.discount, 0), 'status', b.status, 'client_note', left(b.notes, 300)) order by b.starts_at desc)
        from (select * from site_bookings b2 where salon_private.site_wa_key(b2.customer_phone, b2.customer_email, b2.id) = i.ckey order by starts_at desc limit 30) b
        left join site_staff s on s.id = b.staff_id),
      'club', (select jsonb_build_object('name', m.name, 'email', m.email, 'phone', m.phone, 'card', m.card_code, 'since', m.created_at::date,
          'birthday', case when m.birth_day is not null then m.birth_day || '/' || m.birth_month end, 'marketing_ok', m.marketing,
          'credit', site_balance(m.id, 'credit'), 'stamps', site_balance(m.id, 'stamp'), 'group', (select c.name from site_circles c where c.id = m.circle_id),
          'plan', (select jsonb_build_object('plan', p.name, 'status', su.status, 'renews_or_ends', su.current_period_end::date, 'cancel_at_end', su.cancel_at_period_end)
                   from site_subscriptions su left join site_plans p on p.id = su.plan_id where su.member_id = m.id),
          'ledger', (select jsonb_agg(jsonb_build_object('at', l.created_at::date, 'kind', l.kind, 'delta', l.delta, 'reason', l.reason, 'note', l.note) order by l.id desc)
                     from (select * from site_ledger where member_id = m.id order by id desc limit 15) l),
          'gift_cards_bought', (select count(*) from site_gift_cards g where g.buyer_id = m.id))
        from site_members m where salon_private.site_wa_key(m.phone, m.email, m.id) = i.ckey or salon_private.site_wa_digits(m.phone) = i.ckey
          or lower(m.email) in (select lower(b3.customer_email) from site_bookings b3 where salon_private.site_wa_key(b3.customer_phone, b3.customer_email, b3.id) = i.ckey)
        limit 1)
      )), '[]'::jsonb)) into r
    from (select * from ids where ckey is not null and ckey <> '' limit 5) i;
    return r;

  elsif p_name = 'club' then
    -- Emily Club, prepaid credit, plans and gift cards in one overview.
    select jsonb_build_object(
      'members', (select count(*) from site_members),
      'members_joined_in_range', (select count(*) from site_members where created_at >= v_lo and created_at < v_hi),
      'marketing_opt_in', (select count(*) from site_members where marketing),
      'credit_outstanding_eur', (select coalesce(sum(delta), 0) from site_ledger where kind = 'credit'),
      'stamps_outstanding', (select coalesce(sum(delta), 0) from site_ledger where kind = 'stamp'),
      'ledger_in_range', (select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'reason', reason, 'lines', n, 'total', t)), '[]'::jsonb)
        from (select kind, reason, count(*) n, sum(delta) t from site_ledger where created_at >= v_lo and created_at < v_hi group by 1, 2) l),
      'plans', (select coalesce(jsonb_agg(jsonb_build_object('plan', coalesce(p.name, su.plan_id), 'status', su.status, 'count', su.n)), '[]'::jsonb)
        from (select plan_id, status, count(*) n from site_subscriptions group by 1, 2) su left join site_plans p on p.id = su.plan_id),
      'gift_cards', (select jsonb_build_object('sold', count(*), 'sold_eur', coalesce(sum(amount), 0),
          'sold_in_range', count(*) filter (where created_at >= v_lo and created_at < v_hi),
          'sold_in_range_eur', coalesce(sum(amount) filter (where created_at >= v_lo and created_at < v_hi), 0),
          'redeemed', count(*) filter (where redeemed_at is not null),
          'open', count(*) filter (where redeemed_at is null and (expires_at is null or expires_at > now())),
          'open_eur', coalesce(sum(amount) filter (where redeemed_at is null and (expires_at is null or expires_at > now())), 0),
          'expiring_30_days', count(*) filter (where redeemed_at is null and expires_at between now() and now() + interval '30 days'))
        from site_gift_cards),
      'birthdays_next_30_days', (select coalesce(jsonb_agg(jsonb_build_object('name', name, 'phone', phone, 'date', nb) order by nb), '[]'::jsonb)
        from (select name, phone, (select min(d) from (select make_date(y, birth_month,
                  least(birth_day, extract(day from make_date(y, birth_month, 1) + interval '1 month' - interval '1 day')::int)) d
                from unnest(array[extract(year from v_today)::int, extract(year from v_today)::int + 1]) y) dd where d >= v_today) nb
              from site_members where birth_day between 1 and 31 and birth_month between 1 and 12) bd
        where nb <= v_today + 30),
      'range', jsonb_build_array(v_from, v_to)) into r;
    return r;

  elsif p_name = 'shop' then
    -- Products (stock) and shop orders.
    select jsonb_build_object(
      'products', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'brand', brand, 'category', category, 'price', price,
          'in_stock', in_stock, 'on_site', active) order by sort, name), '[]'::jsonb)
        from site_products where (v_q is null or name ilike '%' || v_q || '%' or brand ilike '%' || v_q || '%' or category ilike '%' || v_q || '%')),
      'orders_in_range', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', salon_private.site_wa_local(created_at), 'client', customer_name,
          'phone', customer_phone, 'items', items, 'total', total, 'status', status) order by created_at desc), '[]'::jsonb)
        from (select * from site_orders where created_at >= v_lo and created_at < v_hi and (v_status is null or status = v_status) order by created_at desc limit v_limit) o),
      'open_orders', (select count(*) from site_orders where status in ('new', 'ready')),
      'range', jsonb_build_array(v_from, v_to)) into r;
    return r;

  elsif p_name = 'catalog' then
    -- Services and prices, the team, deals, plans and salon details.
    select jsonb_build_object(
      'services', (select jsonb_agg(jsonb_build_object('id', id, 'category', category, 'name', name, 'minutes', duration, 'price', price, 'active', active) order by sort) from site_services),
      'team', (select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'title', title, 'admin', is_admin, 'active', active, 'on_site', listed, 'weekly_hours', hours) order by sort) from site_staff),
      'deals', (select jsonb_agg(jsonb_build_object('id', id, 'title', title, 'percent', percent, 'days', days, 'from', from_time, 'to', to_time,
          'valid', jsonb_build_array(valid_from, valid_to), 'members_only', members_only, 'active', active)) from site_deals),
      'plans', (select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'name', name, 'price', price, 'credit', credit, 'active', active) order by sort) from site_plans),
      'salon', (select data - 'themes' - 'default_theme' - 'tryon' from site_settings limit 1)) into r;
    return r;
  end if;

  return jsonb_build_object('error', 'unknown tool ' || coalesce(p_name, ''));
end $$;
commit;
