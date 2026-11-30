begin;
alter table public.letters add column number_only_import boolean not null default false;
alter table public.letters add constraint number_only_import_source
 check (not number_only_import or (source='UPLOAD' and manual_number_reservation_id is null and finalized_at is null));

create or replace function app.require_r05_numbering_consent() returns trigger
language plpgsql set search_path=public,pg_temp as $$
begin
 if not new.number_only_import and old.official_number is null and new.official_number is not null
  and new.official_sender_id is not null and new.required_signature_count>0
  and exists(select 1 from unnest(new.signer_ids) signer where not exists(
   select 1 from r05_signing_consents c where c.letter_id=new.id and c.approval_cycle=new.approval_cycle
    and c.approval_version_id=new.approval_plan_version and c.signer_id=signer
  ))
 then raise exception 'Nomor surat memerlukan otorisasi seluruh penandatangan.';end if;
 return new;
end $$;

create function public.save_number_only_import(p_actor uuid,p_data jsonb,p_document jsonb)
returns uuid language plpgsql security invoker set search_path=public,pg_temp as $$
declare v_id uuid;
begin
 if p_data->>'source' is distinct from 'UPLOAD' or p_data->>'manualNumberId' is not null
 or nullif(p_data->>'officialSenderId','') is null then
  raise exception 'Impor arsip sumber tidak valid.';
 end if;
 v_id:=save_letter_draft(p_actor,(p_data-'numberArea'-'stampArea')||jsonb_build_object('areas','[]'::jsonb),p_document);
 -- Keep the designated officers and R.05 approval plan. Signing takes place outside this service.
 update letters set number_only_import=true, signature_mode='EXTERNAL' where id=v_id;
 return v_id;
end $$;

create function public.advance_number_only_import(p_actor uuid,p_letter uuid,p_action text,p_revision integer,p_confirm_self boolean,p_note text)
returns text language plpgsql security invoker set search_path=public,pg_temp as $$
declare l letters; dest text;
begin
 select * into l from letters where id=p_letter for update;
 if l.id is null or not l.number_only_import then raise exception 'Surat bukan impor arsip sumber.';end if;
 if l.status='NUMBERED' and l.official_number is not null and (
  (p_action='SUBMIT' and l.creator_id=p_actor and (app.active_assignment(p_actor)).id is not null) or
  (p_action='APPROVE' and exists(select 1 from approval_steps s
   where s.letter_id=l.id and s.cycle=l.approval_cycle and s.approver_id=p_actor and s.status='APPROVED'
   and app.approval_roles_valid(p_actor,s.required_roles,l.creator_unit_id,l.letter_type_id)))
 ) then return l.status; end if;
 if p_action='SUBMIT' then
  dest:=submit_letter_for_approval(p_actor,p_letter,p_revision,p_confirm_self);
 elsif p_action='APPROVE' then
  dest:=review_letter(p_actor,p_letter,p_action,p_revision,p_note);
 else raise exception 'Tindakan penerbitan tidak valid.';
 end if;
 if dest='READY_TO_ISSUE' then
  perform issue_letter_number(l.id,l.creator_id,'issue-'||l.id::text);
  return 'NUMBERED';
 end if;
 return dest;
end $$;

revoke all on function public.save_number_only_import(uuid,jsonb,jsonb), public.advance_number_only_import(uuid,uuid,text,integer,boolean,text) from public,anon,authenticated;
grant execute on function public.save_number_only_import(uuid,jsonb,jsonb), public.advance_number_only_import(uuid,uuid,text,integer,boolean,text) to service_role;
notify pgrst,'reload schema';
commit;
