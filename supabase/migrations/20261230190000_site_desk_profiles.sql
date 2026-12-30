-- The salon's shared login may change what the website says about each technician: portrait, album, text and
-- social links. Not the name, hours, services, or whether the person is on the website: those stay with the admins.
create or replace function salon.site_desk_profiles() returns jsonb
language plpgsql stable security definer set search_path = pg_catalog as $$
begin
  if salon.site_is_desk() is not true then raise exception 'forbidden'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'slug', s.slug, 'name', s.name, 'title', s.title, 'bio', s.bio, 'specialties', s.specialties,
      'photo_url', s.photo_url, 'gallery', s.gallery, 'instagram', s.instagram, 'social_links', s.social_links) order by s.sort, s.name), '[]'::jsonb)
    from salon.site_staff s where s.active and s.listed and not s.login_only);
end $$;

-- p_set: the changed fields. p_seen: what those fields were when the page was opened, so that two devices
-- can't silently undo each other's work. Answers {"ok": true} or {"error": why}.
create or replace function salon.site_desk_profile_save(p_id text, p_set jsonb, p_seen jsonb) returns jsonb
language plpgsql security definer set search_path = pg_catalog as $$
declare s salon.site_staff; o jsonb; n salon.site_staff; k text; u text;
  c_photo constant text := '^https://fmrnqepyyjucnfbrqawl\.supabase\.co/storage/v1/object/public/salon-media/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$';
begin
  if salon.site_is_desk() is not true then raise exception 'forbidden'; end if;
  if jsonb_typeof(p_set) is distinct from 'object' or jsonb_typeof(p_seen) is distinct from 'object' then return '{"error":"bad"}'; end if;
  select * into s from salon.site_staff x where x.id = p_id and x.active and x.listed and not x.login_only for update;
  if s.id is null then return '{"error":"not_found"}'; end if;
  o := to_jsonb(s);
  for k in select jsonb_object_keys(p_set) loop
    if k not in ('title', 'bio', 'specialties', 'photo_url', 'gallery', 'instagram', 'social_links') then return '{"error":"bad"}'; end if;
    if k in ('specialties', 'gallery') and jsonb_typeof(p_set -> k) <> 'array' or k in ('title', 'bio') and jsonb_typeof(p_set -> k) <> 'string' then return '{"error":"bad"}'; end if;
    if o -> k is distinct from p_seen -> k then return '{"error":"changed"}'; end if;
  end loop;
  n := jsonb_populate_record(s, p_set);
  if length(btrim(n.title)) not between 1 and 80 or length(n.bio) > 1500 then return '{"error":"too_long"}'; end if;
  if cardinality(n.specialties) > 20 or exists (select 1 from unnest(n.specialties) t where t is null or length(btrim(t)) not between 1 and 60) then return '{"error":"too_long"}'; end if;
  if cardinality(n.gallery) > 200 then return '{"error":"too_many"}'; end if;
  -- Only pictures from the salon's own storage, a ready-made portrait, or one that was already there.
  if n.photo_url is distinct from s.photo_url and n.photo_url !~ c_photo and n.photo_url !~ '^/staff-avatars/portrait-[1-5]\.svg$' then return '{"error":"bad_photo"}'; end if;
  foreach u in array n.gallery loop
    if u is null or (u !~ c_photo and not u = any (s.gallery)) then return '{"error":"bad_photo"}'; end if;
  end loop;
  if n.instagram is distinct from s.instagram and (length(n.instagram) > 512 or n.instagram !~ '^https://(www\.)?instagram\.com/[^[:space:]\\]+$') then return '{"error":"bad_link"}'; end if;
  begin
    update salon.site_staff x set title = btrim(n.title), bio = n.bio, specialties = n.specialties, photo_url = n.photo_url, gallery = n.gallery,
      instagram = n.instagram, social_links = coalesce(n.social_links, '{}'::jsonb) where x.id = s.id;
  exception when check_violation then return '{"error":"bad_link"}'; -- the table's own rule for the other links
  end;
  return '{"ok":true}';
end $$;
revoke all on function salon.site_desk_profiles(), salon.site_desk_profile_save(text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function salon.site_desk_profiles(), salon.site_desk_profile_save(text, jsonb, jsonb) to authenticated;
notify pgrst, 'reload schema';
