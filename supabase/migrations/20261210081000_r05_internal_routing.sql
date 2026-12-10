begin;

-- Preserve the dispatch authorization already attached to previously issued mail.
do $$
declare definition text;
begin
 definition:=pg_get_functiondef('app.r05_internal_senders(uuid,uuid)'::regprocedure);
 execute replace(definition,'FUNCTION app.r05_internal_senders(','FUNCTION app.r05_internal_senders_legacy(');
end $$;
revoke all on function app.r05_internal_senders_legacy(uuid,uuid) from public,anon,authenticated;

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
 select creator from levels where creator_rank>=recipient_rank
   and recipient_code<>'DIR'
   and not (recipient_code='SM' and unit_id<>recipient_unit)
 union
 select m.id from memberships m cross join levels l
 where l.recipient_code='DIR' and m.code='GM' and (l.creator_code<>'GM' or m.id=creator)
 union
 select m.id from memberships m cross join levels l
 where l.recipient_code='SM' and l.unit_id<>l.recipient_unit
   and m.code='SM' and m.unit_id=l.unit_id and (l.creator_code<>'SM' or m.id=creator)
 union
 select m.id from memberships m cross join levels l
 where l.creator_rank<l.recipient_rank and m.id<>recipient
 and l.recipient_code<>'DIR'
 and not (l.recipient_code='SM' and l.unit_id<>l.recipient_unit)
 and case
   when l.creator_rank=1 then m.code='GM'
   else m.rank=l.recipient_rank
 end
 and (exists(select 1 from hierarchy h where h.id=m.unit_id)
      or exists(select 1 from supervisors s where s.assignment_id=m.assignment_id))
$$;
do $$
declare definition text; patched text;
begin
 definition:=pg_get_functiondef('app.can_dispatch_letter(uuid,uuid)'::regprocedure);
 patched:=replace(definition,
   'exists(select 1 from app.r05_internal_senders(l.creator_id,l.recipient_user_id) s where s=p_actor)',
   format('(exists(select 1 from app.r05_internal_senders(l.creator_id,l.recipient_user_id) s where s=p_actor)
     or (l.status=''NUMBERED'' and l.issued_at<%L::timestamptz and exists(
       select 1 from app.r05_internal_senders_legacy(l.creator_id,l.recipient_user_id) s where s=p_actor)))',clock_timestamp()));
 if patched=definition then raise exception 'Definisi kewenangan pengiriman berbeda'; end if;
 execute patched;

 -- Auto-numbering already emits NUMBER_ISSUED. Keep it and the approval audit.
 definition:=pg_get_functiondef('public.review_letter(uuid,uuid,text,integer,text)'::regprocedure);
 patched:=replace(definition,
   'insert into notifications(recipient_id,letter_id,event_type,title,is_read) values(l.creator_id,l.id,p_action,''Keputusan persetujuan telah dicatat.'',false);',
   'if l.creator_id<>p_actor and dest<>''NUMBERED'' then
      insert into notifications(recipient_id,letter_id,event_type,title,is_read) values(l.creator_id,l.id,p_action,''Keputusan persetujuan telah dicatat.'',false);
    end if;');
 if patched=definition then raise exception 'Definisi notifikasi persetujuan berbeda'; end if;
 execute patched;
end $$;

notify pgrst,'reload schema';
commit;
