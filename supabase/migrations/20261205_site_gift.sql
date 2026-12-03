-- Gift cards that look like a gift: a card style, a personal message, and named treats.
-- The card opens from a link (/gift/CODE); whoever has the code can see it and add it to their own card.
set search_path = salon, public, extensions;

alter table salon.site_gift_cards add column if not exists style text not null default 'marble';
alter table salon.site_gift_cards add column if not exists message text;
alter table salon.site_gift_cards add column if not exists title text;   -- set for a treat, e.g. "Μανικιούρ και πεντικιούρ"
alter table salon.site_plans add column if not exists description text;   -- a gift plan with a description is a treat
alter table salon.site_plans add column if not exists description_en text;

create or replace function salon.site_gift_style(p text) returns text
language sql immutable as $$ select case when p in ('marble', 'deep', 'ribbon', 'note') then p else 'marble' end $$;

-- What the gift link shows. The code is the secret; nothing else about the buyer or the salon's records is exposed.
create or replace function salon.site_gift_view(p_code text) returns jsonb
language sql stable security definer set search_path = salon, public, extensions as $$
  select jsonb_build_object('code', g.code, 'amount', g.amount, 'style', g.style, 'recipient', g.recipient_name, 'message', g.message,
                            'from', g.buyer_name, 'title', g.title, 'used', g.redeemed_at is not null, 'expires', g.expires_at)
  from site_gift_cards g
  where length(coalesce(p_code, '')) >= 8 and g.code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g'))
$$;

-- A gift card sold at the till, with a style and message. p_plan = a treat or fixed amount from site_plans; otherwise p_amount.
create or replace function salon.site_gift_sell(p_amount numeric, p_plan text default null, p_buyer text default null, p_recipient text default null,
                                               p_style text default 'marble', p_message text default null)
returns text language plpgsql security definer set search_path = salon, public, extensions as $$
declare v_code text := site_code(10); pl site_plans; v_amount numeric := p_amount; v_title text;
begin
  if not site_is_admin() then raise exception 'forbidden'; end if;
  if coalesce(p_plan, '') <> '' then
    select * into pl from site_plans where id = p_plan and kind = 'gift';
    if pl.id is null then raise exception 'not_found'; end if;
    v_amount := pl.credit; if pl.description is not null then v_title := pl.name; end if;
  end if;
  if coalesce(v_amount, 0) < 5 or v_amount > 500 then raise exception 'bad_amount'; end if;
  insert into site_gift_cards (code, amount, buyer_name, recipient_name, sold_by, style, message, title)
    values (v_code, v_amount, nullif(trim(p_buyer), ''), nullif(trim(p_recipient), ''), (site_me()).id, site_gift_style(p_style), nullif(left(trim(p_message), 200), ''), v_title);
  return v_code;
end $$;

-- Cards bought online carry the same extras. This rewrites two lines of site_pay_apply and stops if they are not found.
do $$
declare src text := pg_get_functiondef('salon.site_pay_apply(text, text, text, uuid, text, jsonb)'::regprocedure); a text; b text;
begin
  if position('site_gift_style' in src) > 0 then return; end if;
  a := replace(src, 'buyer_name, recipient_name, ref)', 'buyer_name, recipient_name, ref, style, message, title)');
  b := replace(a, 'nullif(p_data ->> ''recipient'', ''''), p_ref);',
       'nullif(p_data ->> ''recipient'', ''''), p_ref, site_gift_style(p_data ->> ''style''), nullif(left(p_data ->> ''message'', 200), ''''), case when pl.description is not null then pl.name end);');
  if a = src or b = a then raise exception 'site_pay_apply has changed; update this migration'; end if;
  execute b;
end $$;

-- The buyer's own list gets the treat name too.
do $$
declare src text := pg_get_functiondef('salon.site_club_me()'::regprocedure); a text;
begin
  if position('''title'', g.title' in src) > 0 then return; end if;
  a := replace(src, '''recipient'', g.recipient_name)', '''recipient'', g.recipient_name, ''title'', g.title, ''style'', g.style)');
  if a = src then raise exception 'site_club_me has changed; update this migration'; end if;
  execute a;
end $$;

grant execute on function salon.site_gift_view(text), salon.site_gift_style(text) to anon, authenticated, service_role;
grant execute on function salon.site_gift_sell(numeric, text, text, text, text, text) to authenticated;

-- Three starter treats from the price list (the owner renames or hides them under Admin > Club).
insert into salon.site_plans (id, kind, name, name_en, price, credit, sort, description, description_en) values
  ('gift-manipedi', 'gift', 'Μανικιούρ και πεντικιούρ', 'Manicure and pedicure', 39, 39, 8, 'Ημιμόνιμο στα χέρια και στα πόδια.', 'Gel polish on hands and feet.'),
  ('gift-festive', 'gift', 'Γιορτινό μανικιούρ', 'Festive manicure', 25, 25, 9, 'Ενισχυμένο ημιμόνιμο με χτιστά σχέδια.', 'Reinforced gel manicure with built designs.'),
  ('gift-duo', 'gift', 'Για δύο', 'For two', 34, 34, 10, 'Δύο μανικιούρ ημιμόνιμο, για να έρθετε παρέα.', 'Two gel manicures, to come together.')
on conflict (id) do nothing;
