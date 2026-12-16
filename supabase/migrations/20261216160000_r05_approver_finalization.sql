-- The actor who approved the version and triggered automatic numbering owns finalization.
create function public.can_finalize_letter_output(p_actor uuid, p_letter uuid)
returns boolean
language sql stable
set search_path = public, pg_temp
as $$
  select coalesce((
    select p_actor = coalesce(
      (select a.actor_id
       from audit_logs a
       where a.letter_id = l.id
         and a.action = 'AUTO_NUMBER_AFTER_APPROVAL'
         and a.version_id = l.approval_plan_version
         and l.official_sender_id is not null
         and l.required_signature_count = 0
         and not l.number_only_import
         and l.manual_number_reservation_id is null
       order by a.occurred_at desc
       limit 1),
      l.creator_id
    ) and (app.active_assignment(p_actor)).id is not null
    from letters l
    where l.id = p_letter
  ), false);
$$;

revoke all on function public.can_finalize_letter_output(uuid, uuid) from public, anon, authenticated;
grant execute on function public.can_finalize_letter_output(uuid, uuid) to service_role;

do $$
declare
  target regprocedure;
  definition text;
  creator_check text;
begin
  foreach target in array array[
    'public.record_numbered_document(uuid,uuid,uuid,jsonb)'::regprocedure,
    'public.finalize_letter(uuid,uuid,integer,boolean)'::regprocedure,
    'public.finalize_letter_with_pdf(uuid,uuid,integer,uuid,jsonb)'::regprocedure
  ] loop
    definition := pg_get_functiondef(target);
    creator_check := case when target = 'public.record_numbered_document(uuid,uuid,uuid,jsonb)'::regprocedure
      then 'l.creator_id is distinct from p_actor'
      else 'l.creator_id<>p_actor'
    end;
    if strpos(definition, creator_check) = 0 then
      raise exception 'Finalization authorization guard not found in %', target;
    end if;
    execute replace(definition, creator_check, 'not public.can_finalize_letter_output(p_actor, l.id)');
  end loop;
end $$;
