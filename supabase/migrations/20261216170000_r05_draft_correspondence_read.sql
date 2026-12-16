-- Reuse the read predicate shared by letters, version previews and workflow history.
-- Mutation RPCs and write policies retain their own actor and status guards.
do $$
declare
  definition text := pg_get_functiondef('app.can_read_letter_for_pre_review(uuid,uuid)'::regprocedure);
  sender_guard constant text := '(l.official_sender_id=p_actor and l.finalized_at is not null)';
  approval_guard constant text := 'a.version_id=l.current_version_id';
begin
  if strpos(definition, sender_guard) = 0 or strpos(definition, approval_guard) = 0 then
    raise exception 'Unexpected correspondence read predicate';
  end if;
  definition := replace(definition, sender_guard,
    '(l.official_sender_id=p_actor and (app.active_assignment(p_actor)).id is not null)');
  definition := replace(definition, approval_guard, $guard$(
    a.version_id=l.current_version_id or (
      l.status='NUMBERED'
      and a.status='APPROVED'
      and a.cycle=l.approval_cycle
      and a.version_id=l.approval_plan_version
    )
  )$guard$);
  execute definition;
end $$;
