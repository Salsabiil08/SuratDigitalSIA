begin;
create or replace function public.read_admin_number_history_v2(p_actor uuid, p_search text default '', p_type text default '', p_year integer default null,
 p_month integer default null, p_status text default '', p_offset integer default 0, p_limit integer default 50)
returns table (issuance_id uuid, sequence_number integer, official_number text, letter_date date,
 type_name text, unit_name text, sender_name text, recipient_name text,
 subject text, month integer, year integer, number_status text)
language sql stable security invoker set search_path=public,pg_temp as $$
 with history as (
  select n.id,n.sequence_number,n.official_number,l.letter_date,t.code,t.name as type_name,u.name as unit_name,
   s.full_name as sender_name,coalesce(r.full_name,nullif(concat_ws(' / ',l.recipient_external_name,l.recipient_external_org),'')) as recipient_name,
   l.subject,n.issued_at,n.year,n.status
  from number_issuances n join letters l on l.id=n.letter_id
  join letter_types t on t.id=l.letter_type_id
  left join organizational_units u on u.id=l.creator_unit_id
  left join profiles s on s.id=coalesce(l.official_sender_id,l.creator_id)
  left join profiles r on r.id=l.recipient_user_id
  where n.official_number is not null and exists(select 1 from profiles where id=p_actor and is_active and system_role='SUPER_ADMIN')
  union all
  select m.id,m.sequence_number,m.official_number,l.letter_date,t.code,t.name,u.name,
   s.full_name,coalesce(r.full_name,nullif(concat_ws(' / ',l.recipient_external_name,l.recipient_external_org),'')),
   coalesce(l.subject,m.subject),m.created_at,m.year,
   case when m.status='CANCELLED' or l.status='CANCELLED' then 'CANCELLED' else 'ISSUED' end
  from manual_number_reservations m join letter_types t on t.id=m.letter_type_id
  left join letters l on l.id=m.letter_id
  left join organizational_units u on u.id=m.creator_unit_id
  left join profiles s on s.id=coalesce(l.official_sender_id,l.creator_id,m.owner_id)
  left join profiles r on r.id=l.recipient_user_id
  where exists(select 1 from profiles where id=p_actor and is_active and system_role='SUPER_ADMIN')
    and not exists(select 1 from number_issuances n where n.official_number=m.official_number)
 )
 select h.id,h.sequence_number,h.official_number,h.letter_date,h.type_name,h.unit_name,h.sender_name,h.recipient_name,
  h.subject,extract(month from h.issued_at at time zone 'Asia/Jakarta')::integer,h.year,h.status
 from history h
 where (p_type='' or h.code=p_type)
 and (p_status='' or (p_status='ISSUED' and h.status in ('ISSUED','ALLOCATED','COMPLETED')) or h.status=p_status)
 and (p_year is null or h.year=p_year)
 and (p_month is null or extract(month from h.issued_at at time zone 'Asia/Jakarta')=p_month)
 and (p_search='' or strpos(lower(concat_ws(' ',h.official_number,h.unit_name,h.sender_name,h.recipient_name,h.subject)),lower(left(p_search,150)))>0)
 order by h.issued_at desc nulls last,h.id
 offset greatest(p_offset,0) limit least(greatest(p_limit,1),500)
$$;
create or replace function public.read_number_register(p_search text default '', p_type text default '', p_year integer default null,
 p_month integer default null, p_status text default '', p_offset integer default 0, p_limit integer default 50)
returns table (issuance_id uuid, sequence_number integer, official_number text, letter_date date,
 type_name text, unit_name text, sender_name text, recipient_name text,
 subject text, month integer, year integer, number_status text)
language sql stable security invoker set search_path=public,pg_temp as $$
 with history as (
  select n.id,n.sequence_number,n.official_number,l.letter_date,t.code,t.name as type_name,u.name as unit_name,
   s.full_name as sender_name,coalesce(r.full_name,nullif(concat_ws(' / ',l.recipient_external_name,l.recipient_external_org),'')) as recipient_name,
   l.subject,n.issued_at,n.year,n.status
  from number_issuances n join letters l on l.id=n.letter_id
  join letter_types t on t.id=l.letter_type_id
  left join organizational_units u on u.id=l.creator_unit_id
  left join profiles s on s.id=coalesce(l.official_sender_id,l.creator_id)
  left join profiles r on r.id=l.recipient_user_id
  where n.official_number is not null and app.can_read_letter(l.id)
  union all
  select m.id,m.sequence_number,m.official_number,l.letter_date,t.code,t.name,u.name,
   s.full_name,coalesce(r.full_name,nullif(concat_ws(' / ',l.recipient_external_name,l.recipient_external_org),'')),
   coalesce(l.subject,m.subject),m.created_at,m.year,
   case when m.status='CANCELLED' or l.status='CANCELLED' then 'CANCELLED' else 'ISSUED' end
  from manual_number_reservations m join letter_types t on t.id=m.letter_type_id
  left join letters l on l.id=m.letter_id
  left join organizational_units u on u.id=m.creator_unit_id
  left join profiles s on s.id=coalesce(l.official_sender_id,l.creator_id,m.owner_id)
  left join profiles r on r.id=l.recipient_user_id
  where m.owner_id=auth.uid()
    and not exists(select 1 from number_issuances n where n.official_number=m.official_number)
 )
 select h.id,h.sequence_number,h.official_number,h.letter_date,h.type_name,h.unit_name,h.sender_name,h.recipient_name,
  h.subject,extract(month from h.issued_at at time zone 'Asia/Jakarta')::integer,h.year,h.status
 from history h
 where (p_type='' or h.code=p_type)
 and (p_status='' or (p_status='ISSUED' and h.status in ('ISSUED','ALLOCATED','COMPLETED')) or h.status=p_status)
 and (p_year is null or h.year=p_year)
 and (p_month is null or extract(month from h.issued_at at time zone 'Asia/Jakarta')=p_month)
 and (p_search='' or strpos(lower(concat_ws(' ',h.official_number,h.unit_name,h.sender_name,h.recipient_name,h.subject)),lower(left(p_search,150)))>0)
 order by h.issued_at desc nulls last,h.id
 offset greatest(p_offset,0) limit least(greatest(p_limit,1),500)
$$;
revoke all on function public.read_admin_number_history_v2(uuid,text,text,integer,integer,text,integer,integer) from public,anon,authenticated;
grant execute on function public.read_admin_number_history_v2(uuid,text,text,integer,integer,text,integer,integer) to service_role;
notify pgrst,'reload schema';
commit;
