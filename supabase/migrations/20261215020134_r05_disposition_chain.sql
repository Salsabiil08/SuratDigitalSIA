begin;

alter table public.dispositions add column parent_disposition_id uuid references public.dispositions(id),
 add column archived_reason text,
 add column waiting_on_child boolean not null default false;
create unique index disposition_one_child on public.dispositions(parent_disposition_id) where parent_disposition_id is not null;

-- Company-wide roles have no unit restriction. Older master links can skip
-- the GM level; permit the unique active company-level supervisor in that case.
create function app.disposition_direct_reports(p_actor uuid)
returns table(profile_id uuid) language sql stable security invoker set search_path=public,pg_temp as $$
 with active as (
  select a.id,a.profile_id,a.unit_id,a.supervisor_assignment_id,p.level
  from profiles u cross join lateral app.active_assignment(u.id) a
  join positions p on p.id=a.position_id
  where u.is_active and u.system_role is distinct from 'SUPER_ADMIN'
 ), manager as (select * from active where profile_id=p_actor)
 select r.profile_id from manager m join active r on r.level=m.level-1
 left join active configured on configured.id=r.supervisor_assignment_id
 where m.level between 2 and 4 and r.profile_id<>m.profile_id
 and (
   (m.level=2 and r.unit_id=m.unit_id and r.supervisor_assignment_id=m.id)
   or (m.level in (3,4) and
       (r.supervisor_assignment_id=m.id or
        (configured.level is distinct from m.level and
         (select count(*) from active where level=m.level)=1)))
 )
$$;

create function public.disposition_direct_reports(p_actor uuid)
returns table(profile_id uuid) language sql stable security invoker set search_path=public,pg_temp as $$
 select * from app.disposition_direct_reports(p_actor)
$$;

create function app.guard_disposition_handoff() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
 if tg_op='UPDATE' and new.giver_id=old.giver_id and new.recipient_id=old.recipient_id
   and new.request_decision is not distinct from old.request_decision then return new; end if;
 if tg_op='INSERT' and new.parent_disposition_id is null then return new; end if;
 if new.requester_id is not null and new.request_decision is distinct from 'FOLLOW_UP' then return new; end if;
 if not exists(select 1 from app.disposition_direct_reports(new.giver_id) r where r.profile_id=new.recipient_id)
 then raise exception 'Pilih bawahan langsung yang berwenang sesuai Master Organisasi.'; end if;
 return new;
end $$;
create trigger disposition_handoff before insert or update of giver_id,recipient_id,request_decision
 on public.dispositions for each row execute function app.guard_disposition_handoff();

-- Replace only the old rank test; keep the existing decision audit and notice.
do $$
declare original text; revised text;
begin
 original:=pg_get_functiondef('public.decide_disposition_request(uuid,uuid,integer,text,text,uuid)'::regprocedure);
 revised:=regexp_replace(original,'    assignee_assignment:=app.active_assignment\(p_assignee\);[\s\S]*?    end if;',
 '    if not exists(select 1 from app.disposition_direct_reports(p_actor) r where r.profile_id=p_assignee) then
      raise exception ''Pilih penanggung jawab bawahan langsung sesuai kewenangan Anda.'';
    end if;');
 if revised=original then raise exception 'Definisi keputusan disposisi tidak sesuai.'; end if;
 execute revised;
end $$;

create or replace function public.disposition_workflow(p_actor uuid,p_action text,p_id uuid default null,p_revision integer default null,p_data jsonb default '{}')
returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare d dispositions; child uuid; target uuid; operation uuid; existing disposition_operations; fingerprint text; instruction_text text;
begin
 if p_action='CREATE' then raise exception 'Sertakan disposisi saat membuat surat internal.'; end if;
 select * into d from dispositions where id=p_id for update;
 if not found or d.archived_reason is not null then raise exception 'Disposisi aktif tidak tersedia.';end if;
 if d.requester_id is not null and (d.request_decision is distinct from 'FOLLOW_UP' or p_action='EDIT') then
  raise exception 'Tindakan ini tidak tersedia untuk permintaan disposisi.';
 end if;
 if p_action='FORWARD' then
  if p_actor is distinct from d.recipient_id or (app.active_assignment(p_actor)).id is null then
   raise exception 'Hanya pelaksana aktif yang dapat meneruskan disposisi.';
  end if;
  operation:=nullif(p_data->>'operationKey','')::uuid;
  if operation is null then raise exception 'Kunci tindakan disposisi wajib diisi.'; end if;
  fingerprint:=md5(jsonb_build_object('action',p_action,'id',p_id,'revision',p_revision,'data',p_data)::text);
  perform pg_advisory_xact_lock(hashtextextended(p_actor::text||':'||operation::text,0));
  select * into existing from disposition_operations where actor_id=p_actor and operation_key=operation;
  if found then
   if existing.request_hash<>fingerprint then raise exception 'Kunci tindakan sudah dipakai untuk permintaan lain.';end if;
   return existing.disposition_id;
  end if;
  if d.revision is distinct from p_revision or d.status not in ('NEW','IN_PROGRESS','REVISION_REQUESTED')
    or d.source_dispatch_id is null or d.response_letter_id is not null
    or not exists(select 1 from letters where id=d.letter_id and status='NUMBERED')
    or exists(select 1 from dispositions where parent_disposition_id=d.id) then
   raise exception 'Disposisi tidak dapat diteruskan pada tahap ini.';
  end if;
  target:=nullif(p_data->>'recipientId','')::uuid;
  instruction_text:=trim(coalesce(p_data->>'note',''));
  if length(instruction_text) not between 1 and 5000 then raise exception 'Isi instruksi penerusan.';end if;
  if not exists(select 1 from app.disposition_direct_reports(p_actor) r where r.profile_id=target) then
   raise exception 'Pilih penerima yang merupakan bawahan langsung.';
  end if;
  insert into dispositions(parent_disposition_id,giver_id,recipient_id,letter_id,source_dispatch_id,subject,instruction,priority,due_date,status,requires_letter)
   values(d.id,p_actor,target,d.letter_id,d.source_dispatch_id,d.subject,instruction_text,d.priority,d.due_date,'NEW',false)
   returning id into child;
  update dispositions set status='IN_PROGRESS',waiting_on_child=true,revision=revision+1 where id=d.id;
  insert into disposition_operations(actor_id,operation_key,action,disposition_id,request_hash)
   values(p_actor,operation,p_action,child,fingerprint);
  insert into notifications(recipient_id,letter_id,disposition_id,event_type,title,is_read)
   values(target,d.letter_id,child,'DISPOSITION','Disposisi diteruskan kepada Anda',false);
  insert into audit_logs(actor_id,letter_id,action,entity_type,entity_id,reason,metadata)
   values(p_actor,d.letter_id,'DISPOSITION_FORWARD','dispositions',child::text,instruction_text,
    jsonb_build_object('parent',d.id,'assignee',target));
  return child;
 end if;
 if p_action in ('START','ATTACH') and d.waiting_on_child then
  raise exception 'Tunggu hasil bawahan sebelum melanjutkan tugas.';
 end if;
 if p_action='SUBMIT' and exists(select 1 from dispositions where parent_disposition_id=d.id and status<>'DONE') then
  raise exception 'Periksa dan terima hasil bawahan sebelum mengirim hasil ke pemberi tugas.';
 end if;
 if p_action='EDIT' and nullif(p_data->>'recipientId','')::uuid is distinct from d.recipient_id
    and not exists(select 1 from app.disposition_direct_reports(p_actor) r where r.profile_id=nullif(p_data->>'recipientId','')::uuid) then
  raise exception 'Pilih bawahan langsung yang berwenang.';
 end if;
 if p_action='EDIT' and (d.parent_disposition_id is not null or exists(select 1 from dispositions where parent_disposition_id=d.id)) then
  raise exception 'Rangkaian instruksi yang telah diteruskan tidak dapat diubah.';
 end if;
 child:=disposition_workflow_pre_r05_requests(p_actor,p_action,p_id,p_revision,p_data);
 if p_action='ACCEPT' and d.parent_disposition_id is not null then
  update dispositions set waiting_on_child=false,revision=revision+1 where id=d.parent_disposition_id and waiting_on_child;
 elsif p_action='ACCEPT' and d.status='IN_REVIEW' and d.requester_id is not null and d.requester_id<>d.recipient_id then
  insert into notifications(recipient_id,letter_id,disposition_id,event_type,title,is_read)
   values(d.requester_id,d.letter_id,d.id,'DISPOSITION','Tindak lanjut disposisi telah selesai',false);
 end if;
 return child;
end $$;

create or replace function app.guard_r05_disposition_result_link() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 if exists(select 1 from dispositions where id=new.disposition_id and
  (archived_reason is not null or waiting_on_child or
   (requester_id is not null and request_decision is distinct from 'FOLLOW_UP'))) then
  raise exception 'Surat hasil belum tersedia untuk tahap disposisi ini.';
 end if;
 return new;
end $$;

revoke all on function app.disposition_direct_reports(uuid), public.disposition_direct_reports(uuid),
 app.guard_disposition_handoff() from public,anon,authenticated;
grant execute on function app.disposition_direct_reports(uuid), public.disposition_direct_reports(uuid) to service_role;

-- Preserve the exact pre-change row for any invalid open legacy task.
create table app.disposition_chain_archive_backup (id uuid primary key, snapshot jsonb not null);
alter table app.disposition_chain_archive_backup enable row level security;
revoke all on app.disposition_chain_archive_backup from public,anon,authenticated;
insert into app.disposition_chain_archive_backup(id,snapshot)
select d.id,to_jsonb(d) from dispositions d
where d.status in ('NEW','IN_PROGRESS','REVISION_REQUESTED','IN_REVIEW')
 and (d.requester_id is null or d.request_decision='FOLLOW_UP')
 and not exists(select 1 from app.disposition_direct_reports(d.giver_id) r where r.profile_id=d.recipient_id);

update dispositions d set archived_reason='Penugasan lama tidak memiliki hubungan bawahan langsung yang sah.',revision=d.revision+1
from app.disposition_chain_archive_backup b where b.id=d.id;
insert into audit_logs(letter_id,action,entity_type,entity_id,status_before,status_after,reason)
select d.letter_id,'DISPOSITION_LEGACY_ARCHIVED','dispositions',d.id::text,d.status,'ARCHIVED',d.archived_reason
from dispositions d join app.disposition_chain_archive_backup b on b.id=d.id;

do $$
declare original text; revised text;
begin
 original:=pg_get_functiondef('public.get_disposition_letter_context(uuid)'::regprocedure);
 revised:=replace(original,'''status'',d.status','''status'',case when d.archived_reason is not null then ''ARCHIVED'' when d.waiting_on_child then ''WAITING_CHILD'' when d.request_decision in (''APPROVED'',''REJECTED'') then d.request_decision else d.status end');
 if revised=original then raise exception 'Definisi ringkasan disposisi tidak sesuai.';end if;
 execute revised;
end $$;

notify pgrst,'reload schema';
commit;
