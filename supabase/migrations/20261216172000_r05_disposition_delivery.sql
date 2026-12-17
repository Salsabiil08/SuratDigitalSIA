begin;

-- Keep immutable evidence of each existing request and its notification routing
-- before correcting delivery. Never synthesize decisions or change source letters.
create table app.disposition_delivery_repair_backup (
  disposition_id uuid primary key,
  disposition_before jsonb not null,
  notifications_before jsonb not null,
  captured_at timestamptz not null default now()
);
alter table app.disposition_delivery_repair_backup enable row level security;
revoke all on app.disposition_delivery_repair_backup from public, anon, authenticated;
insert into app.disposition_delivery_repair_backup(disposition_id,disposition_before,notifications_before)
select d.id,to_jsonb(d),
  coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at)
            from public.notifications n where n.disposition_id=d.id),'[]'::jsonb)
from public.dispositions d
where d.requester_id is not null;

do $guard$
begin
  if exists(
    select 1 from public.dispositions d
    left join public.letters l on l.id=d.letter_id
    where d.requester_id is not null and l.official_sender_id is null
  ) then
    raise exception 'Surat asal tidak memiliki pengirim resmi. Koreksi manual diperlukan.';
  end if;
end $guard$;

-- The integrated-document guard freezes recipient_id once an old official
-- disposition is DONE. Do NOT rewrite historical assignment identities.
-- Record decision delivery separately, preserving the immutable task row.
alter table public.dispositions
  add column decision_receiver_id uuid references public.profiles(id);
update public.dispositions d
set decision_receiver_id=l.official_sender_id
from public.letters l
where l.id=d.letter_id and d.requester_id is not null
  and d.request_decision is not null;

drop policy dispositions_select on public.dispositions;
create policy dispositions_select on public.dispositions for select to authenticated
using (app.active_disposition_session() and (
  auth.uid() in (giver_id,recipient_id,requester_id)
  or (request_decision is not null and auth.uid()=decision_receiver_id)
));

-- Notification rows are append-only except read-state. Do not rewrite
-- historical notification ownership. Create a single official-sender notice
-- only when the old decision notice had been addressed elsewhere.
insert into public.notifications(recipient_id,letter_id,disposition_id,event_type,title,is_read)
select l.official_sender_id,d.letter_id,d.id,'DISPOSITION',
       case d.request_decision when 'APPROVED' then 'Permintaan disposisi disetujui'
       when 'REJECTED' then 'Permintaan disposisi ditolak'
       else 'Disposisi memerlukan tindak lanjut' end,false
from public.dispositions d join public.letters l on l.id=d.letter_id
where d.request_decision in ('APPROVED','REJECTED')
  and l.official_sender_id is distinct from d.requester_id
  and not exists (
    select 1 from public.notifications n
    where n.disposition_id=d.id and n.recipient_id=l.official_sender_id
      and n.title=case d.request_decision
        when 'APPROVED' then 'Permintaan disposisi disetujui'
        when 'REJECTED' then 'Permintaan disposisi ditolak'
        else 'Disposisi memerlukan tindak lanjut' end
  );

insert into public.audit_logs(letter_id,action,entity_type,entity_id,reason,metadata)
select d.letter_id,'DISPOSITION_DELIVERY_RECONCILED','dispositions',d.id::text,
       'Alamat penerima keputusan dipulihkan tanpa mengubah penugasan historis.',
       jsonb_build_object('official_sender_id',l.official_sender_id,
                          'requester_id',d.requester_id,
                          'original_recipient_id',b.disposition_before->>'recipient_id')
from public.dispositions d
join app.disposition_delivery_repair_backup b on b.disposition_id=d.id
join public.letters l on l.id=d.letter_id
where d.request_decision in ('APPROVED','REJECTED')
  and b.disposition_before->>'recipient_id' is distinct from l.official_sender_id::text;

-- The official sender of a decided request can read its actual result evidence,
-- but never another unit's unrelated dispositions. Keep the existing active
-- account requirement and exact disposition participant condition.
create or replace function app.disposition_participant(p_id uuid)
returns boolean language sql stable security definer
set search_path=public,pg_temp as $participant$
  select exists(select 1 from public.profiles where id=auth.uid() and is_active)
    and exists(
      select 1 from public.dispositions d
      where d.id=p_id
        and (auth.uid() in (d.giver_id,d.recipient_id)
          or (d.request_decision is not null and d.decision_receiver_id=auth.uid()))
    )
$participant$;

-- Replace only the affected fragments of the existing vetted RPC bodies.
-- This retains the direct-supervisor checks, revision lock, audit and workflow.
do $patch$
declare original text; revised text;
begin
  original:=pg_get_functiondef('public.decide_disposition_request(uuid,uuid,integer,text,text,uuid)'::regprocedure);
  if position('recipient_id=case when p_decision=''FOLLOW_UP'' then p_assignee else requester_id end' in original)=0
     or position('from (select d.requester_id recipient union select p_assignee where p_decision=''FOLLOW_UP'') recipients' in original)=0 then
    raise exception 'Definisi RPC keputusan berubah. Migrasi dibatalkan.';
  end if;
  revised:=replace(original,
    'recipient_id=case when p_decision=''FOLLOW_UP'' then p_assignee else requester_id end',
    'recipient_id=case when p_decision=''FOLLOW_UP'' then p_assignee else (select official_sender_id from letters where id=d.letter_id) end');
  revised:=replace(revised,
    '    request_decided_at=now(),revision=revision+1,',
    '    request_decided_at=now(),decision_receiver_id=(select official_sender_id from letters where id=d.letter_id),revision=revision+1,');
  revised:=replace(revised,
    'from (select d.requester_id recipient union select p_assignee where p_decision=''FOLLOW_UP'') recipients',
    'from (select (select official_sender_id from letters where id=d.letter_id) recipient union select p_assignee where p_decision=''FOLLOW_UP'') recipients where recipient is not null');
  revised:=replace(revised,
    '  if p_decision=''FOLLOW_UP'' then',
    '  if not exists(select 1 from letters where id=d.letter_id and official_sender_id is not null) then raise exception ''Pengirim resmi surat belum tercatat.''; end if;'||chr(10)||'  if p_decision=''FOLLOW_UP'' then');
  if revised=original then raise exception 'RPC keputusan tidak berhasil diperbarui.';end if;
  execute revised;

  original:=pg_get_functiondef('app.open_disposition_on_dispatch()'::regprocedure);
  if position('values(new.primary_recipient_id,origin.creator_id,origin.creator_id,origin.id,' in original)=0 then
    raise exception 'Definisi pembukaan permintaan disposisi berubah. Migrasi dibatalkan.';
  end if;
  revised:=replace(original,
    'values(new.primary_recipient_id,origin.creator_id,origin.creator_id,origin.id,',
    'values(new.primary_recipient_id,origin.official_sender_id,origin.creator_id,origin.id,');
  revised:=replace(revised,
    '  if not origin.include_disposition then return new; end if;',
    '  if not origin.include_disposition then return new; end if;'||chr(10)||
    '  if origin.official_sender_id is null then raise exception ''Pengirim resmi surat belum tercatat.''; end if;');
  execute revised;

  original:=pg_get_functiondef('public.disposition_workflow(uuid,text,uuid,integer,jsonb)'::regprocedure);
  if position('and d.requester_id<>d.recipient_id then' in original)=0
     or position('values(d.requester_id,d.letter_id,d.id,''DISPOSITION'',''Tindak lanjut disposisi telah selesai'',false)' in original)=0 then
    raise exception 'Definisi notifikasi hasil disposisi berubah. Migrasi dibatalkan.';
  end if;
  revised:=replace(original,
    'and d.requester_id<>d.recipient_id then',
    'and exists(select 1 from letters l where l.id=d.letter_id and l.official_sender_id is not null) then');
  revised:=replace(revised,
    'values(d.requester_id,d.letter_id,d.id,''DISPOSITION'',''Tindak lanjut disposisi telah selesai'',false)',
    'select l.official_sender_id,d.letter_id,d.id,''DISPOSITION'',''Tindak lanjut disposisi telah selesai'',false from letters l where l.id=d.letter_id');
  execute revised;
end $patch$;

notify pgrst,'reload schema';
commit;
