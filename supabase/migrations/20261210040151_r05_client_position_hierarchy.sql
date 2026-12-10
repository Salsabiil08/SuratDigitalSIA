begin;

-- Keep existing job identities, assignments, approvals and signing mandates.
update public.positions
set level=case code when 'GM' then 3 when 'SM' then 2 end
where code in ('GM','SM') and level is distinct from case code when 'GM' then 3 when 'SM' then 2 end;

-- Use the same rank as the active position record for relative review authority.
create or replace function app.review_hierarchy(p_creator uuid,p_reviewer uuid) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select p_creator<>p_reviewer and exists(
  select 1 from positions c join positions r on true
  where c.id=(app.active_assignment(p_creator)).position_id
    and r.id=(app.active_assignment(p_reviewer)).position_id
    and c.code in ('STF','SM','GM','DIR') and r.code in ('SM','GM','DIR') and r.level>c.level
 );
$$;

create or replace function app.content_approver(p_creator uuid,p_approver uuid) returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
 select p_creator<>p_approver and exists(
  select 1 from positions c join positions a on true
  where c.id=(app.active_assignment(p_creator)).position_id
    and a.id=(app.active_assignment(p_approver)).position_id
    and c.code in ('STF','SM','GM') and a.code in ('SM','GM','DIR') and a.level>c.level
    and (a.code<>'GM' or (app.active_assignment(p_creator)).unit_id=(app.active_assignment(p_approver)).unit_id)
 );
$$;

do $$
declare definition text; updated text;
begin
  definition:=pg_get_functiondef('app.r05_internal_senders(uuid,uuid)'::regprocedure);
  updated:=replace(definition,'array_position(array[''STF'',''GM'',''SM'',''DIR''],pos.code)','case when pos.code in (''STF'',''SM'',''GM'',''DIR'') then pos.level end');
  if updated=definition then raise exception 'Definisi tingkatan pengirim resmi berbeda'; end if;
  updated:=replace(updated,'when l.creator_rank=1 then m.rank=2 or (l.recipient_rank=4 and m.rank=3)',
    'when l.creator_rank=1 then m.code=''GM'' or (l.recipient_rank=4 and m.code=''SM'')');
  if updated=definition or position('m.rank=2' in updated)>0 then raise exception 'Definisi pengirim resmi berbeda'; end if;
  execute updated;

  -- Same-unit restriction belonged to GM, independent of the new level.
  definition:=pg_get_functiondef('public.decide_disposition_request(uuid,uuid,integer,text,text,uuid)'::regprocedure);
  updated:=replace(definition,'giver_level=2 and','(select code from positions where id=giver_assignment.position_id)=''GM'' and');
  if updated=definition then raise exception 'Definisi keputusan disposisi berbeda'; end if;
  execute updated;

  definition:=pg_get_functiondef('public.disposition_workflow_pre_r05_requests(uuid,text,uuid,integer,jsonb)'::regprocedure);
  updated:=replace(definition,'lvl=2 and','(select code from positions where id=(app.active_assignment(p_actor)).position_id)=''GM'' and');
  if updated=definition then raise exception 'Definisi alur disposisi lama berbeda'; end if;
  execute updated;
  definition:=pg_get_functiondef('public.disposition_workflow_pre_integration(uuid,text,uuid,integer,jsonb)'::regprocedure);
  updated:=replace(definition,'lvl=2 and','(select code from positions where id=a.position_id)=''GM'' and');
  if updated=definition then raise exception 'Definisi pembuatan disposisi berbeda'; end if;
  execute updated;
end $$;
notify pgrst,'reload schema';
commit;
