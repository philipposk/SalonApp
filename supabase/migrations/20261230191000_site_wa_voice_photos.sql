-- WhatsApp voice messages and photos, for both assistants. Additive.
-- A voice message is written down as the words that were heard, with a microphone in front, in place of "[audio]".
-- A photo is never stored: only WhatsApp's own id for it, so that a question that comes right after the photo
-- can still be answered. WhatsApp forgets the photo after 7 days; the row goes with the rest of the chat.
alter table salon_private.site_wa_chat_log add column if not exists media_id text;

-- The words of a client's voice message, or the id of their photo. From now on it counts as something they wrote.
create or replace function salon.site_wa_client_heard(p_secret text, p_phone text, p_wa_id text, p_body text default null, p_media text default null) returns boolean
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_client_ok(p_secret, p_phone) then return false; end if;
  update salon_private.site_wa_chat_log set kind = 'text', body = coalesce(left(p_body, 2000), body), media_id = coalesce(left(p_media, 200), media_id)
    where wa_id = p_wa_id and phone = p_phone and role = 'user' and kind = 'media';
  return found;
end $$;

-- This client's photos of the last 20 minutes up to one message, at most 2, oldest first.
create or replace function salon.site_wa_client_photos(p_secret text, p_phone text, p_log_id bigint) returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_client_ok(p_secret, p_phone) then return '[]'::jsonb; end if;
  return coalesce((select jsonb_agg(x.media_id order by x.id) from (select l.id, l.media_id from salon_private.site_wa_chat_log l
    where l.phone = p_phone and l.role = 'user' and l.media_id is not null and l.id <= p_log_id and l.created_at > now() - interval '20 minutes' order by l.id desc limit 2) x), '[]'::jsonb);
end $$;

-- The same for a linked admin's voice message.
create or replace function salon.site_wa_heard(p_secret text, p_phone text, p_wa_id text, p_body text) returns boolean
language plpgsql volatile security definer set search_path = pg_catalog as $$
begin
  if not salon_private.site_wa_ok(p_secret) then return false; end if;
  update salon.site_wa_log set body = left(p_body, 4000) where wa_id = p_wa_id and phone = p_phone and role = 'user' and body in ('[audio]', '[voice]');
  return found;
end $$;

revoke execute on function salon.site_wa_client_heard(text, text, text, text, text), salon.site_wa_client_photos(text, text, bigint), salon.site_wa_heard(text, text, text, text) from public;
grant execute on function salon.site_wa_client_heard(text, text, text, text, text), salon.site_wa_client_photos(text, text, bigint), salon.site_wa_heard(text, text, text, text) to anon, authenticated;
