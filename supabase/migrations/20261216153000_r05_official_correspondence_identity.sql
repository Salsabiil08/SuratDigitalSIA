begin;

-- Keep each installed register function's filters, privileges and pagination.
do $migration$
declare
  signature regprocedure;
  definition text;
  updated text;
begin
  foreach signature in array array[
    'public.read_number_register(text,text,integer,integer,text,integer,integer)'::regprocedure,
    'public.read_admin_number_history_v2(uuid,text,text,integer,integer,text,integer,integer)'::regprocedure
  ] loop
    definition := pg_get_functiondef(signature);
    updated := replace(definition, 'coalesce(l.official_sender_id,l.creator_id)',
      'coalesce(l.official_sender_id,case when t.category=''BILLING'' then l.signer_ids[1] end)');
    updated := replace(updated, 's.id=coalesce(l.official_sender_id,l.creator_id,m.owner_id)',
      's.id::text=coalesce(l.official_sender_id::text,case when t.category=''BILLING'' then l.signer_ids[1]::text end,m.number_metadata->>''sender'',m.reserved_signer_id::text)');
    if updated=definition or position('coalesce(l.official_sender_id,l.creator_id' in updated)>0 then
      raise exception 'Unexpected register sender mapping in %', signature;
    end if;
    execute updated;
  end loop;

  signature := 'public.list_internal_mailbox(text,text,text,integer,integer)'::regprocedure;
  definition := pg_get_functiondef(signature);
  updated := replace(definition,'join profiles sender on sender.id=d.sender_id',
    'left join profiles sender on sender.id=l.official_sender_id');
  if updated=definition then raise exception 'Unexpected mailbox sender mapping'; end if;
  execute updated;

  signature := 'public.decide_disposition_request(uuid,uuid,integer,text,text,uuid)'::regprocedure;
  definition := pg_get_functiondef(signature);
  updated := replace(definition,
    'where id=d.letter_id and status=''NUMBERED''',
    'where id=d.letter_id and status=''NUMBERED'' and recipient_user_id=p_actor');
  if updated=definition then raise exception 'Unexpected disposition decision guard'; end if;
  execute updated;
end $migration$;

commit;
