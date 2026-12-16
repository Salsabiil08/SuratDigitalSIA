CREATE OR REPLACE FUNCTION public.read_number_register(p_search text DEFAULT ''::text, p_type text DEFAULT ''::text, p_year integer DEFAULT NULL::integer, p_month integer DEFAULT NULL::integer, p_status text DEFAULT ''::text, p_offset integer DEFAULT 0, p_limit integer DEFAULT 50)
 RETURNS TABLE(issuance_id uuid, sequence_number integer, official_number text, letter_date date, type_name text, unit_name text, sender_name text, recipient_name text, subject text, month integer, year integer, number_status text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
 with viewer as (
  select p.id, pos.code as position_code, a.unit_id, p.system_role
  from public.profiles p
  left join lateral app.active_assignment(p.id) a on true
  left join public.positions pos on pos.id=a.position_id
  where p.id=(select auth.uid()) and p.is_active
 ), history as (
  select n.id,n.sequence_number,n.official_number,l.letter_date,t.code,t.name as type_name,u.name as unit_name,
   s.full_name as sender_name,coalesce(r.full_name,nullif(concat_ws(' / ',l.recipient_external_name,l.recipient_external_org),'')) as recipient_name,
   l.subject,n.issued_at,n.year,n.status
  from number_issuances n join letters l on l.id=n.letter_id
  join letter_types t on t.id=l.letter_type_id
  left join organizational_units u on u.id=l.creator_unit_id
  left join profiles s on s.id=coalesce(l.official_sender_id,l.creator_id)
  left join profiles r on r.id=coalesce(l.recipient_user_id,case when t.category='BILLING' then l.signer_ids[2] end)
  cross join viewer v
  where n.official_number is not null
    and not exists(select 1 from app.removed_beta_letters removed where removed.letter_id=l.id)
    and (v.system_role='SUPER_ADMIN' or v.position_code in ('DIR','GM')
      or (v.position_code='SM' and l.creator_unit_id=v.unit_id)
      or n.issued_by=v.id or app.can_read_letter_for(v.id,l.id))
  union all
  select m.id,m.sequence_number,m.official_number,coalesce(m.letter_date,l.letter_date),t.code,t.name,u.name,
   s.full_name,coalesce(m.recipient_name,r.full_name,nullif(concat_ws(' / ',l.recipient_external_name,l.recipient_external_org),'')),
   coalesce(l.subject,m.subject),m.created_at,m.year,
   case when m.status='CANCELLED' or l.status='CANCELLED' then 'CANCELLED' else 'ISSUED' end
  from manual_number_reservations m join letter_types t on t.id=m.letter_type_id
  left join letters l on l.id=m.letter_id
  left join organizational_units u on u.id=m.creator_unit_id
  left join profiles s on s.id=coalesce(l.official_sender_id,l.creator_id,m.owner_id)
  left join profiles r on r.id=coalesce(l.recipient_user_id,case when t.category='BILLING' then l.signer_ids[2] end)
  cross join viewer v
  where (v.system_role='SUPER_ADMIN' or v.position_code in ('DIR','GM')
    or (v.position_code='SM' and m.creator_unit_id=v.unit_id)
    or m.owner_id=v.id or (l.id is not null and app.can_read_letter_for(v.id,l.id)))
    and not exists(select 1 from app.removed_beta_letters removed where removed.letter_id=l.id)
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
$function$;

revoke all on function public.read_number_register(text,text,integer,integer,text,integer,integer) from public,anon;
grant execute on function public.read_number_register(text,text,integer,integer,text,integer,integer) to authenticated;
