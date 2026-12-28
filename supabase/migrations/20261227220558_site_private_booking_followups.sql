-- Private review candidate, no booking mutations or data backfill.
begin;
create table salon_private.dot_booking_followups(
 booking_id uuid primary key references salon.site_bookings(id) on delete cascade,
 tags text[] not null default array[]::text[],
 note text not null default '',
 resolved boolean not null default false,
 revision bigint not null default 1,
 changed_at timestamptz not null default now(),
 check (cardinality(tags)<=3 and array_position(tags,null) is null and tags<@array['confirmation','reschedule','call']::text[]),
 check (length(note)<=1000), check(revision>=1)
);
alter table salon_private.dot_booking_followups enable row level security;
revoke all on salon_private.dot_booking_followups from public,anon,authenticated;

-- Staff receive only their own appointments; admins see all. Scope follows the
-- current assignment, not who initially created the private follow-up.
create function salon.site_booking_followups(p_ids uuid[])
returns table(booking_id uuid,tags text[],note text,resolved boolean,revision text)
language plpgsql stable security definer set search_path=pg_catalog,salon as $$
declare me text; admin boolean;
begin
 select (salon.site_me()).id,salon.site_is_admin() into me,admin;
 if me is null then raise exception 'forbidden';end if;
 if coalesce(cardinality(p_ids),0)>100 then raise exception 'too_many_ids';end if;
 return query select f.booking_id,f.tags,f.note,f.resolved,f.revision::text
 from salon_private.dot_booking_followups f join salon.site_bookings b on b.id=f.booking_id
 where f.booking_id=any(p_ids) and b.kind='booking' and b.status='confirmed'
  and (admin or b.staff_id=me);
end $$;

create function salon.site_save_booking_followup(p_id uuid,p_tags text[],p_note text,p_resolved boolean,p_revision text)
returns table(booking_id uuid,tags text[],note text,resolved boolean,revision text)
language plpgsql security definer set search_path=pg_catalog,salon as $$
#variable_conflict use_column
declare me text; admin boolean; current_rev text; tags_sorted text[];
begin
 select (salon.site_me()).id,salon.site_is_admin() into me,admin;
 if me is null then raise exception 'forbidden';end if;
 if p_tags is null or cardinality(p_tags)>3 or array_position(p_tags,null) is not null or not p_tags<@array['confirmation','reschedule','call']::text[]
    or p_note is null or length(p_note)>1000 or p_resolved is null or p_revision is null then raise exception 'invalid_followup';end if;
 -- Lock and read the authorized appointment, but never update it. Serialization
 -- with cancel/reassign prevents writing follow-up for an obsolete reservation.
 perform 1 from salon.site_bookings b where b.id=p_id and b.status='confirmed' and b.kind='booking'
 and (admin or b.staff_id=me) for update;
 if not found then raise exception 'not_available';end if;
 select f.revision::text into current_rev from salon_private.dot_booking_followups f where f.booking_id=p_id;
 if coalesce(current_rev,'0')<>p_revision then raise exception 'followup_changed';end if;
 select coalesce(array_agg(t order by t),array[]::text[]) into tags_sorted from (select distinct unnest(p_tags) t) q;
 insert into salon_private.dot_booking_followups(booking_id,tags,note,resolved)
 values(p_id,tags_sorted,p_note,p_resolved)
 on conflict(booking_id) do update set tags=excluded.tags,note=excluded.note,resolved=excluded.resolved,
 revision=dot_booking_followups.revision+1,changed_at=now();
 return query select f.booking_id,f.tags,f.note,f.resolved,f.revision::text from salon_private.dot_booking_followups f where f.booking_id=p_id;
end $$;
revoke all on function salon.site_booking_followups(uuid[]),salon.site_save_booking_followup(uuid,text[],text,boolean,text) from public,anon,authenticated;
grant execute on function salon.site_booking_followups(uuid[]),salon.site_save_booking_followup(uuid,text[],text,boolean,text) to authenticated;
commit;
