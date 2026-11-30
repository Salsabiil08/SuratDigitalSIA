-- Normalize verified display names only. Account and letter identifiers and stored documents stay intact.
update public.profiles as p
set full_name = names.person_name
from (values
  ('Ahmad Fauzi (GM Accounting)', 'Ahmad Fauzi'),
  ('Budi Hartono (Direktur Utama)', 'Budi Hartono'),
  ('Doni Pratama (Staff Finance)', 'Doni Pratama'),
  ('Rina Dewi (Staff Accounting)', 'Rina Dewi'),
  ('Siti Rahma (Senior Manager)', 'Siti Rahma'),
  ('Siti Rahma (Senior Manager Finance)', 'Siti Rahma')
) as names(old_name, person_name)
where p.full_name = names.old_name;

-- Billing recipients are officers. Resolve their names through the assigned
-- director, retaining manual recipient metadata where neither identity exists.
do $$
declare target regprocedure; before_sql text; after_sql text;
begin
 foreach target in array array[
  'public.read_admin_number_history_v2(uuid,text,text,integer,integer,text,integer,integer)'::regprocedure,
  'public.read_number_register(text,text,integer,integer,text,integer,integer)'::regprocedure
 ] loop
  before_sql := pg_get_functiondef(target);
  after_sql := replace(before_sql, 'left join profiles r on r.id=l.recipient_user_id',
   'left join profiles r on r.id=coalesce(l.recipient_user_id,case when t.category=''BILLING'' then l.signer_ids[2] end)');
  if before_sql = after_sql then raise exception 'Register identity join not found: %', target; end if;
  execute after_sql;
 end loop;
end $$;
