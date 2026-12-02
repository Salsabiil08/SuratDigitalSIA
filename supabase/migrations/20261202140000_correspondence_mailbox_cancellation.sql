begin;
create or replace function list_internal_mailbox(p_folder text,p_filter text default 'ALL',p_query text default '',p_page integer default 1,p_size integer default 10) returns jsonb
language plpgsql stable security invoker set search_path=public,pg_temp as $$
declare result jsonb;
begin
 if auth.uid() is null or not exists(select 1 from profiles where id=auth.uid() and is_active) then raise exception 'Masuk dengan akun aktif untuk membuka kotak surat.' using errcode='42501';end if;
 if p_folder is null or p_folder not in ('INBOX','OUTBOX') or p_filter is null or p_filter not in ('ALL','UNREAD','UNRECEIVED','RECEIVED','CANCELLED')
 or p_page is null or p_page<1 or p_page>100000 or p_size is null or p_size not in (10,20,50) or length(coalesce(p_query,''))>100 then raise exception 'Pilihan kotak surat tidak valid.';end if;
 with base as (
  select d.id as dispatch_id,d.letter_id,d.sender_id,sender.full_name as sender_name,l.subject,d.official_number,d.sent_at,l.finalized_at,l.status as letter_status,
   (select coalesce(jsonb_agg(jsonb_build_object('profile_id',r.profile_id,'name',person.full_name,'role',r.recipient_role,'read_at',r.read_at,'received_at',r.received_at,'requires_response',r.requires_response,'replied_at',app.official_reply_status(r.dispatch_id,r.profile_id))
     order by case r.recipient_role when 'PRIMARY' then 0 else 1 end,r.profile_id),'[]') from dispatch_recipients r join profiles person on person.id=r.profile_id
     where r.dispatch_id=d.id and (p_folder='OUTBOX' or r.profile_id=auth.uid())) as recipients
  from internal_dispatches d join letters l on l.id=d.letter_id join profiles sender on sender.id=d.sender_id
  where ((p_folder='INBOX' and exists(select 1 from dispatch_recipients mine where mine.dispatch_id=d.id and mine.profile_id=auth.uid()))
    or (p_folder='OUTBOX' and app.can_view_internal_outbox(d.id)))
   and (btrim(coalesce(p_query,''))='' or strpos(lower(coalesce(l.subject,'')),lower(btrim(p_query)))>0
     or strpos(lower(d.official_number),lower(btrim(p_query)))>0 or strpos(lower(coalesce(sender.full_name,'')),lower(btrim(p_query)))>0)
 ), filtered as (
  select * from base where p_filter='ALL'
   or (p_filter='CANCELLED' and letter_status='CANCELLED')
   or (p_filter='UNREAD' and exists(select 1 from jsonb_array_elements(recipients) r where r->>'read_at' is null))
   or (p_filter='UNRECEIVED' and exists(select 1 from jsonb_array_elements(recipients) r where r->>'role'='PRIMARY' and r->>'received_at' is null))
   or (p_filter='RECEIVED' and exists(select 1 from jsonb_array_elements(recipients) r where r->>'role'='PRIMARY' and r->>'received_at' is not null))
 ), meta as (select count(*) as total,greatest(1,ceil(count(*)::numeric/p_size)::integer) as pages from filtered),
 paging as (select total,pages,least(p_page,pages) as page from meta),
 page_rows as (select * from filtered order by sent_at desc,dispatch_id desc limit p_size offset (select (page-1)*p_size from paging))
 select jsonb_build_object('items',(select coalesce(jsonb_agg(to_jsonb(x) order by x.sent_at desc,x.dispatch_id desc),'[]') from page_rows x),
  'total',total,'page',page,'pageSize',p_size,'pages',pages) into result from paging;
 return result;
end $$;

create function app.notify_dispatched_cancellation()
returns trigger language plpgsql security invoker set search_path=public,pg_temp as $$
begin
 insert into notifications(recipient_id,letter_id,cancellation_request_id,event_type,title,is_read)
 select p.id,new.letter_id,new.id,'CANCELLATION_EXECUTED','Surat telah dibatalkan dan sudah tidak berlaku.',false
 from internal_dispatches d join dispatch_recipients r on r.dispatch_id=d.id
 join profiles p on p.id=r.profile_id and p.is_active
 where d.letter_id=new.letter_id
 on conflict do nothing;
 return new;
end $$;
revoke all on function app.notify_dispatched_cancellation() from public,anon,authenticated;
grant execute on function app.notify_dispatched_cancellation() to service_role;
create trigger dispatched_cancellation_notification after update of status on public.cancellation_requests
for each row when (new.status='EXECUTED' and old.status is distinct from new.status)
execute function app.notify_dispatched_cancellation();

notify pgrst,'reload schema';
commit;
