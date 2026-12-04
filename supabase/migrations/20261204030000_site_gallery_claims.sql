-- Optional technician claim workflow. Upload, ordering, publication and
-- direct administrator attribution already work through site_settings RLS.
begin;
create table salon.site_gallery_claims (
  id uuid primary key default pg_catalog.gen_random_uuid(),
  work_id uuid not null,
  technician_id text not null references salon.site_staff(id),
  state text not null default 'pending' check (state in ('pending','approved','declined')),
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (work_id,technician_id),
  check ((state='pending') = (decided_at is null))
);
alter table salon.site_gallery_claims enable row level security;
revoke all on salon.site_gallery_claims from public,anon,authenticated;
grant select on salon.site_gallery_claims to authenticated;
create policy site_gallery_claims_read on salon.site_gallery_claims for select to authenticated
  using (technician_id=(salon.site_me()).id or salon.site_is_admin());

create function salon.site_claim_gallery_work(p_work_id uuid) returns uuid
language plpgsql security definer set search_path = pg_catalog, salon as $$
declare actor text := (salon.site_me()).id; document jsonb; target jsonb; result uuid;
begin
  if actor is null or not exists(select 1 from salon.site_staff_public where id=actor) then
    raise exception 'not_authorized' using errcode='42501';
  end if;
  -- Take the same first lock as review; concurrent gallery edits use this row.
  select data into document from salon.site_settings where id=1 for update;
  if jsonb_typeof(document #> '{gallery_media,items}') is distinct from 'array' then
    raise exception 'not_available' using errcode='22023';
  end if;
  select value into target from jsonb_array_elements(document #> '{gallery_media,items}')
     where value->>'id'=p_work_id::text;
  if not found or nullif(target->>'technicianId','') is not null then
    raise exception 'not_available' using errcode='22023';
  end if;
  insert into salon.site_gallery_claims(work_id,technician_id) values(p_work_id,actor)
    on conflict(work_id,technician_id) do nothing returning id into result;
  if not found then
    select id into result from salon.site_gallery_claims where work_id=p_work_id and technician_id=actor;
  end if;
  return result;
end $$;
revoke all on function salon.site_claim_gallery_work(uuid) from public,anon,authenticated;
grant execute on function salon.site_claim_gallery_work(uuid) to authenticated;

create function salon.site_review_gallery_claim(p_claim_id uuid,p_approve boolean) returns text
language plpgsql security definer set search_path = pg_catalog, salon as $$
declare target salon.site_gallery_claims%rowtype; document jsonb; entry jsonb; ordinal bigint; revision bigint;
begin
  if salon.site_is_admin() is not true then raise exception 'not_authorized' using errcode='42501'; end if;
  if p_approve is null then raise exception 'invalid_decision' using errcode='22023'; end if;
  select data into document from salon.site_settings where id=1 for update;
  select * into target from salon.site_gallery_claims where id=p_claim_id and state='pending' for update;
  if not found then raise exception 'not_pending' using errcode='22023'; end if;
  if not p_approve then
    update salon.site_gallery_claims set state='declined',decided_at=clock_timestamp() where id=target.id;
    return 'declined';
  end if;
  if not exists(select 1 from salon.site_staff_public where id=target.technician_id)
    or jsonb_typeof(document #> '{gallery_media,items}') is distinct from 'array'
    or coalesce(document #>> '{gallery_media,revision}','') !~ '^[0-9]{1,14}$' then
    raise exception 'not_available' using errcode='22023';
  end if;
  select item.value,item.position-1 into entry,ordinal from jsonb_array_elements(document #> '{gallery_media,items}')
    with ordinality as item(value,position) where item.value->>'id'=target.work_id::text;
  if not found or (nullif(entry->>'technicianId','') is not null and entry->>'technicianId'<>target.technician_id) then
    raise exception 'not_available' using errcode='22023';
  end if;
  revision := (document #>> '{gallery_media,revision}')::bigint;
  document := jsonb_set(document,array['gallery_media','items',ordinal::text,'technicianId'],to_jsonb(target.technician_id),true);
  document := jsonb_set(document,'{gallery_media,revision}',to_jsonb(revision+1),true);
  update salon.site_settings set data=document,
    updated_at=greatest(clock_timestamp(),updated_at+interval '1 millisecond') where id=1;
  update salon.site_gallery_claims set state=case when id=target.id then 'approved' else 'declined' end,decided_at=clock_timestamp()
    where work_id=target.work_id and state='pending';
  return 'approved';
end $$;
revoke all on function salon.site_review_gallery_claim(uuid,boolean) from public,anon,authenticated;
grant execute on function salon.site_review_gallery_claim(uuid,boolean) to authenticated;
commit;
