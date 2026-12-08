begin;

-- A single letter type may have independent standard and disposition-specific templates.
alter table public.letter_templates
  add column if not exists template_variant text not null default 'STANDARD'
  check (template_variant in ('STANDARD','WITH_DISPOSITION'));

drop index if exists public.letterhead_one_active_type;
create unique index letterhead_one_active_type_variant
  on public.letter_templates(letter_type_id,template_variant)
  where is_active and template_path is not null;

create function public.publish_letterhead_variant_named(
  p_actor uuid,p_type text,p_variant text,p_path text,p_hash text,p_filename text
) returns uuid
language plpgsql security invoker set search_path=public,pg_temp as $$
declare type_id uuid; template_id uuid; template_version integer;
begin
  if not exists(select 1 from profiles where id=p_actor and is_active and system_role='SUPER_ADMIN') then
    raise exception 'Akun tidak berwenang mengelola kop surat.';
  end if;
  if p_type is distinct from 'IN' or p_variant is distinct from 'WITH_DISPOSITION' then
    raise exception 'Varian kop disposisi hanya tersedia untuk Surat Internal.';
  end if;
  if p_filename is null or length(p_filename)>255 or p_filename !~* '\\.docx$'
     or p_filename ~ '[[:cntrl:]/\\]' then
    raise exception 'Nama berkas DOCX tidak valid.';
  end if;
  if p_path is null or p_hash is null or split_part(coalesce(p_path,''),'/',1)<>p_actor::text
     or p_hash !~ '^[0-9a-f]{64}$'
     or not exists(select 1 from storage.objects where bucket_id='letter-documents' and name=p_path) then
    raise exception 'Berkas kop belum sah.';
  end if;
  select id into type_id from letter_types where code=p_type and is_active for update;
  if type_id is null then raise exception 'Jenis surat tidak aktif.'; end if;
  select coalesce(max(version),0)+1 into template_version
    from letter_templates where letter_type_id=type_id and template_variant=p_variant;
  update letter_templates set is_active=false
    where letter_type_id=type_id and template_variant=p_variant and template_path is not null and is_active;
  insert into letter_templates(letter_type_id,name,version,is_active,template_path,template_hash,original_file_name,template_variant)
    values(type_id,'Kop surat internal dengan disposisi R.05',template_version,true,p_path,p_hash,p_filename,p_variant)
    returning id into template_id;
  insert into audit_logs(actor_id,action,entity_type,entity_id)
    values(p_actor,'LETTERHEAD_PUBLISHED','letter_templates',template_id::text);
  return template_id;
end $$;

revoke all on function public.publish_letterhead_variant_named(uuid,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.publish_letterhead_variant_named(uuid,text,text,text,text,text) to service_role;
notify pgrst,'reload schema';
commit;
