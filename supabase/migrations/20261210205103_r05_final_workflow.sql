begin;
do $$
declare definition text; updated text;
begin
 definition:=pg_get_functiondef('app.r05_internal_senders(uuid,uuid)'::regprocedure);
 execute replace(definition,'FUNCTION app.r05_internal_senders(','FUNCTION app.r05_internal_senders_before_local_sm(');

 definition:=pg_get_functiondef('app.can_dispatch_letter(uuid,uuid)'::regprocedure);
 updated:=replace(definition,'exists(select 1 from app.r05_internal_senders(l.creator_id,l.recipient_user_id) s where s=p_actor)',
 format('(exists(select 1 from app.r05_internal_senders(l.creator_id,l.recipient_user_id) s where s=p_actor)
    or (l.status=''NUMBERED'' and l.issued_at<%L::timestamptz and exists(select 1 from app.r05_internal_senders_before_local_sm(l.creator_id,l.recipient_user_id) s where s=p_actor)))',clock_timestamp()));
 if updated=definition then raise exception 'Definisi pengiriman berbeda';end if;
 execute updated;

 definition:=pg_get_functiondef('public.manage_payment_account(uuid,uuid,uuid,text,text,boolean)'::regprocedure);
 updated:=replace(definition,'app.can_manage_payment_accounts(p_actor)',
   'exists(select 1 from public.profiles p where p.id=p_actor and p.is_active and p.system_role=''SUPER_ADMIN'')');
 if updated=definition then raise exception 'Definisi master rekening berbeda';end if;
 execute updated;
end $$;
revoke all on function app.r05_internal_senders_before_local_sm(uuid,uuid) from public,anon,authenticated;
create or replace function app.r05_internal_senders(creator uuid, recipient uuid) returns setof uuid
language sql stable security definer set search_path=public,pg_temp as $$
 with recursive memberships as (
   select p.id, a.unit_id, a.id as assignment_id,a.supervisor_assignment_id, pos.code,
          case when pos.code in ('STF','SM','GM','DIR') then pos.level end as rank
   from profiles p
   cross join lateral app.active_assignment(p.id) a
   join positions pos on pos.id=a.position_id and pos.is_active
   join organizational_units u on u.id=a.unit_id and u.is_active
 ), levels as (
   select c.rank as creator_rank,r.rank as recipient_rank,c.unit_id,c.code as creator_code,r.code as recipient_code,r.unit_id as recipient_unit
   from memberships c join memberships r on r.id=recipient
   where c.id=creator and creator<>recipient and c.rank is not null and r.rank is not null
 ), supervisors(assignment_id,supervisor_assignment_id) as (
   select m.assignment_id,m.supervisor_assignment_id from memberships m where m.id=creator
   union
   select m.assignment_id,m.supervisor_assignment_id from memberships m join supervisors s on m.assignment_id=s.supervisor_assignment_id
 ), hierarchy(id,parent_id) as (
   select u.id,u.parent_id from organizational_units u join levels l on l.unit_id=u.id
   union
   select u.id,u.parent_id from organizational_units u join hierarchy h on h.parent_id=u.id
   where u.is_active
 )
 select creator from levels where (creator_rank>=recipient_rank or (creator_code='STF' and recipient_code='SM' and unit_id=recipient_unit))
   and recipient_code not in ('DIR','GM')
   and not (recipient_code='SM' and unit_id<>recipient_unit)
 union
 select m.id from memberships m cross join levels l
 where l.recipient_code='DIR' and m.code='GM' and (l.creator_code<>'GM' or m.id=creator)
 union
 select m.id from memberships m cross join levels l
 where (l.recipient_code='GM' or (l.recipient_code='SM' and l.unit_id<>l.recipient_unit))
   and m.code='SM' and m.unit_id=l.unit_id and (l.creator_code<>'SM' or m.id=creator)
 union
 select m.id from memberships m cross join levels l
 where l.creator_rank<l.recipient_rank and m.id<>recipient
 and l.recipient_code not in ('DIR','GM')
 and not (l.creator_code='STF' and l.recipient_code='SM' and l.unit_id=l.recipient_unit)
 and not (l.recipient_code='SM' and l.unit_id<>l.recipient_unit)
 and case
   when l.creator_rank=1 then m.code='GM'
   else m.rank=l.recipient_rank
 end
 and (exists(select 1 from hierarchy h where h.id=m.unit_id)
      or exists(select 1 from supervisors s where s.assignment_id=m.assignment_id))
$$;
alter table public.document_categories add column numbering_code text unique
  check (numbering_code is null or numbering_code ~ '^[A-Z]{3}$');

update public.document_categories set numbering_code=case code
  when 'PERMOHONAN' then 'PMH' when 'PEMBERITAHUAN' then 'PBT' when 'LAPORAN' then 'LAP' end
where code in ('PERMOHONAN','PEMBERITAHUAN','LAPORAN');

do $category$
declare definition text; updated text;
begin
 definition:=pg_get_functiondef('public.issue_letter_number_core(uuid,uuid,text)'::regprocedure);
 updated:=replace(definition,'v_number text;','v_number text; v_category_code text;');
 updated:=replace(updated,'v_number := build_official_number(v_series.pattern, v_seq, v_now, v_unit, v_pos, v_type.code);',
 $patch$v_number := build_official_number(v_series.pattern, v_seq, v_now, v_unit, v_pos, v_type.code);
 select numbering_code into v_category_code from document_categories where id=v_letter.category_id;
 if v_category_code is not null then
   if v_number !~ '/[0-9]{2}\.[0-9]{4}$' then raise exception 'Seri kategori harus diakhiri periode bulan dan tahun.';end if;
   v_number := regexp_replace(v_number,'/([0-9]{2}\.[0-9]{4})$','/'||v_category_code||'/\1');
 end if;$patch$);
 updated:=replace(updated,'''type'', v_type.code)::text','''type'', v_type.code, ''category'', v_category_code)::text');
 if position('select numbering_code into v_category_code' in updated)=0 then raise exception 'Definisi penomoran berbeda';end if;
 execute updated;
end $category$;

notify pgrst,'reload schema';
commit;
