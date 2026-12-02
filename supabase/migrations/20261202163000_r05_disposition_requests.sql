begin;

alter table letters add column include_disposition boolean not null default false;
alter table dispositions
  add column requester_id uuid references profiles(id),
  add column request_decision text check(request_decision in ('APPROVED','REJECTED','FOLLOW_UP')),
  add column request_note text,
  add column request_decided_at timestamptz;
create unique index disposition_one_request_per_dispatch on dispositions(source_dispatch_id) where requester_id is not null;

create table disposition_pdf_versions (
  disposition_id uuid primary key references dispositions(id),
  source_dispatch_id uuid not null references internal_dispatches(id),
  storage_path text not null unique,
  file_hash text not null,
  created_at timestamptz not null default now()
);
alter table disposition_pdf_versions enable row level security;
revoke all on disposition_pdf_versions from public,anon,authenticated;
grant select,insert on disposition_pdf_versions to service_role;

create function app.active_disposition_session() returns boolean
language sql stable security definer set search_path=public,pg_temp as $$
  select exists(select 1 from profiles where id=auth.uid() and is_active)
$$;
revoke all on function app.active_disposition_session() from public,anon;
grant execute on function app.active_disposition_session() to authenticated;

drop policy dispositions_select on dispositions;
create policy dispositions_select on dispositions for select to authenticated using (
  app.active_disposition_session() and auth.uid() in (giver_id,recipient_id,requester_id)
);

create function app.check_disposition_request_target(p_requester uuid,p_recipient uuid) returns void
language plpgsql security invoker set search_path=public,pg_temp as $$
declare requester_level integer; recipient_level integer;
begin
  select level into requester_level from positions where id=(app.active_assignment(p_requester)).position_id;
  select level into recipient_level from positions where id=(app.active_assignment(p_recipient)).position_id;
  if requester_level not between 1 and 3 or requester_level is null or recipient_level is null
     or recipient_level not between 2 and 4 or recipient_level <= requester_level then
    raise exception 'Pilih penerima disposisi dengan jabatan lebih tinggi dari pembuat surat.';
  end if;
end $$;

create function save_internal_draft_with_disposition(p_actor uuid,p_data jsonb,p_document jsonb) returns uuid
language plpgsql security invoker set search_path=public,pg_temp as $$
declare saved uuid; requested boolean;
begin
  if p_data->>'letterTypeCode' is distinct from 'IN' or p_data->>'source' is distinct from 'CREATE'
     or jsonb_typeof(p_data->'includeDisposition') is distinct from 'boolean' then
    raise exception 'Disposisi hanya dapat disertakan pada Buat Surat Internal.';
  end if;
  requested := (p_data->>'includeDisposition')::boolean;
  if requested then perform app.check_disposition_request_target(p_actor,(p_data->>'recipientUserId')::uuid); end if;
  saved := save_letter_draft(p_actor,p_data,p_document);
  update letters set include_disposition=requested where id=saved and creator_id=p_actor and status='DRAFT';
  return saved;
end $$;

create function app.guard_r05_disposition_result_link() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
begin
  if exists(select 1 from dispositions where id=new.disposition_id and requester_id is not null
    and request_decision is distinct from 'FOLLOW_UP') then
    raise exception 'Surat hasil hanya tersedia untuk disposisi yang memerlukan tindak lanjut.';
  end if;
  return new;
end $$;
create trigger r05_disposition_result_link_guard before insert on disposition_result_links
for each row execute function app.guard_r05_disposition_result_link();
revoke all on function app.guard_r05_disposition_result_link() from public,anon,authenticated;
grant execute on function app.guard_r05_disposition_result_link() to service_role;

create function app.open_disposition_on_dispatch() returns trigger
language plpgsql security invoker set search_path=public,pg_temp as $$
declare origin letters; request_id uuid;
begin
  select * into strict origin from letters where id=new.letter_id;
  if not origin.include_disposition then return new; end if;
  perform app.check_disposition_request_target(origin.creator_id,new.primary_recipient_id);
  insert into dispositions(giver_id,recipient_id,requester_id,letter_id,source_dispatch_id,subject,instruction,priority,status,requires_letter)
  values(new.primary_recipient_id,origin.creator_id,origin.creator_id,origin.id,new.id,left(origin.subject,250),'','NORMAL','NEW',false)
  returning id into request_id;
  insert into notifications(recipient_id,letter_id,disposition_id,event_type,title,is_read)
  values(new.primary_recipient_id,origin.id,request_id,'DISPOSITION','Permintaan disposisi menunggu keputusan Anda',false);
  insert into audit_logs(actor_id,letter_id,action,entity_type,entity_id,metadata)
  values(new.sender_id,origin.id,'DISPOSITION_REQUESTED','dispositions',request_id::text,jsonb_build_object('requester_id',origin.creator_id));
  return new;
end $$;
create trigger open_r05_disposition after insert on internal_dispatches
for each row execute function app.open_disposition_on_dispatch();

create function decide_disposition_request(p_actor uuid,p_id uuid,p_revision integer,p_decision text,p_note text,p_assignee uuid default null) returns uuid
language plpgsql security invoker set search_path=public,pg_temp as $$
declare d dispositions; assignee_level integer; giver_level integer; giver_assignment user_assignments; assignee_assignment user_assignments;
begin
  select * into d from dispositions where id=p_id for update;
  giver_assignment:=app.active_assignment(p_actor);
  if d.requester_id is null or p_actor is distinct from d.giver_id or giver_assignment.id is null then
    raise exception 'Keputusan hanya dapat diberikan penerima surat yang berwenang.';
  end if;
  if not exists(select 1 from letters where id=d.letter_id and status='NUMBERED') then
    raise exception 'Surat asal sudah tidak berlaku.';
  end if;
  if d.request_decision is not null or d.revision is distinct from p_revision then
    raise exception 'Permintaan disposisi sudah berubah.';
  end if;
  if p_decision is null or p_decision not in ('APPROVED','REJECTED','FOLLOW_UP') or length(coalesce(p_note,'')) > 5000
     or (p_decision <> 'APPROVED' and nullif(trim(p_note),'') is null) then
    raise exception 'Isi alasan penolakan atau instruksi tindak lanjut.';
  end if;
  if p_decision='FOLLOW_UP' then
    assignee_assignment:=app.active_assignment(p_assignee);
    select level into giver_level from positions where id=giver_assignment.position_id;
    select level into assignee_level from positions where id=assignee_assignment.position_id;
    if assignee_level is null or assignee_level >= giver_level
       or (giver_level=2 and giver_assignment.unit_id is distinct from assignee_assignment.unit_id) then
      raise exception 'Pilih penanggung jawab di bawah kewenangan Anda.';
    end if;
  end if;
  update dispositions set request_decision=p_decision,request_note=nullif(trim(p_note),''),
    request_decided_at=now(),revision=revision+1,
    recipient_id=case when p_decision='FOLLOW_UP' then p_assignee else requester_id end,
    instruction=case when p_decision='FOLLOW_UP' then trim(p_note) else instruction end,
    status=case when p_decision='FOLLOW_UP' then 'NEW' else 'DONE' end,
    completed_at=case when p_decision='FOLLOW_UP' then null else now() end
    where id=d.id;
  insert into notifications(recipient_id,letter_id,disposition_id,event_type,title,is_read)
  select recipient,d.letter_id,d.id,'DISPOSITION',case p_decision when 'APPROVED' then 'Permintaan disposisi disetujui'
    when 'REJECTED' then 'Permintaan disposisi ditolak' else 'Disposisi memerlukan tindak lanjut' end,false
    from (select d.requester_id recipient union select p_assignee where p_decision='FOLLOW_UP') recipients;
  insert into audit_logs(actor_id,letter_id,action,entity_type,entity_id,reason,metadata)
  values(p_actor,d.letter_id,'DISPOSITION_REQUEST_'||p_decision,'dispositions',d.id::text,nullif(trim(p_note),''),jsonb_build_object('assignee',p_assignee));
  return d.id;
end $$;

alter function disposition_workflow(uuid,text,uuid,integer,jsonb) rename to disposition_workflow_pre_r05_requests;
create function disposition_workflow(p_actor uuid,p_action text,p_id uuid default null,p_revision integer default null,p_data jsonb default '{}') returns uuid
language plpgsql security invoker set search_path=public,pg_temp as $$
declare d dispositions;
begin
  if p_action='CREATE' then raise exception 'Sertakan disposisi saat membuat surat internal.'; end if;
  select * into d from dispositions where id=p_id for update;
  if d.requester_id is not null and (d.request_decision is distinct from 'FOLLOW_UP' or p_action='EDIT') then
    raise exception 'Tindakan ini tidak tersedia untuk permintaan disposisi.';
  end if;
  return disposition_workflow_pre_r05_requests(p_actor,p_action,p_id,p_revision,p_data);
end $$;

revoke all on function app.check_disposition_request_target(uuid,uuid),app.open_disposition_on_dispatch(),
  save_internal_draft_with_disposition(uuid,jsonb,jsonb),decide_disposition_request(uuid,uuid,integer,text,text,uuid),
  disposition_workflow(uuid,text,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function app.check_disposition_request_target(uuid,uuid),app.open_disposition_on_dispatch(),
  save_internal_draft_with_disposition(uuid,jsonb,jsonb),decide_disposition_request(uuid,uuid,integer,text,text,uuid),
  disposition_workflow(uuid,text,uuid,integer,jsonb) to service_role;
commit;
