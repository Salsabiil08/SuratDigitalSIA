CREATE OR REPLACE FUNCTION public.take_official_number(p_actor uuid, p_type text, p_subject text, p_sender uuid, p_recipient uuid, p_recipient_text text, p_category text, p_date date, p_key uuid)
 RETURNS manual_number_reservations
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare a user_assignments;t letter_types;s number_series;r manual_number_reservations;pos uuid;yr integer;seq integer;floor_value integer;unit_code text;pos_code text;v_now timestamptz:=now();number text; p_signer uuid; category_value text; recipient_name text; meta jsonb;
begin
 a:=app.active_assignment(p_actor);if a.id is null then raise exception 'Akun tidak memiliki penugasan aktif.';end if;
 if p_key is null or nullif(trim(p_subject),'') is null or length(trim(p_subject))>500 then raise exception 'Jenis dan perihal surat wajib diisi.';end if;
 perform pg_advisory_xact_lock(hashtextextended('manual-number:'||p_actor::text||p_key::text,0));
 select * into t from letter_types where code=p_type and is_active;if t.id is null then raise exception 'Jenis surat tidak tersedia.';end if;
 select * into r from manual_number_reservations where owner_id=p_actor and request_key=p_key;
 meta:=jsonb_build_object('sender',p_sender,'recipient',p_recipient,'recipientText',nullif(btrim(p_recipient_text),''),'category',p_category,'date',p_date);
 if r.id is not null then
  if r.letter_type_id<>t.id or r.subject<>trim(p_subject) or not r.standalone or r.number_metadata is distinct from meta then raise exception 'Permintaan sudah tercatat. Buka nomor yang sudah diambil.';end if;
  return r;
 end if;
 if p_date is null or p_date<(v_now at time zone 'Asia/Jakarta')::date then raise exception 'Tanggal surat mundur memerlukan alur khusus.';end if;
 select numbering_code into category_value from document_categories where code=p_category and is_active;
 if category_value is null then raise exception 'Pilih kategori surat yang aktif.';end if;
 if t.category='BILLING' then
  if t.creator_unit_id is distinct from a.unit_id then raise exception 'Surat penagihan khusus unit Finance.';end if;
  if (select count(*) from profiles f cross join lateral app.active_assignment(f.id) x join positions j on j.id=x.position_id where f.is_active and app.valid_signer(f.id) and j.code='SM' and x.unit_id=t.creator_unit_id)<>1 or (select count(*) from profiles f cross join lateral app.active_assignment(f.id) x join positions j on j.id=x.position_id where f.is_active and app.valid_signer(f.id) and j.code='DIR')<>1 then raise exception 'Konfigurasi pejabat tagihan belum unik atau belum aktif.'; end if;
  if not exists(select 1 from profiles f cross join lateral app.active_assignment(f.id) x join positions j on j.id=x.position_id where f.is_active and app.valid_signer(f.id) and j.code='SM' and x.unit_id=t.creator_unit_id and f.id=p_sender) or not exists(select 1 from profiles f cross join lateral app.active_assignment(f.id) x join positions j on j.id=x.position_id where f.is_active and app.valid_signer(f.id) and j.code='DIR' and f.id=p_recipient) then raise exception 'Kepada dan Dari tagihan berubah. Muat ulang halaman.'; end if;
  select full_name into recipient_name from profiles where id=p_recipient and is_active;
 elsif t.category='INTERNAL' then
  if p_recipient is null or p_sender is null or not exists(select 1 from app.r05_internal_senders(p_actor,p_recipient) sender where sender=p_sender)
  then raise exception 'Kepada dan Dari tidak sesuai penugasan aktif.';end if;
  if p_sender<>p_actor then raise exception 'Penerbitan memerlukan persetujuan pengirim resmi. Nomor belum diterbitkan.';end if;
  select full_name into recipient_name from profiles where id=p_recipient and is_active;
 elsif t.category='EXTERNAL' then
  if p_sender is null or not app.valid_signer(p_sender) then raise exception 'Pilih pengirim resmi yang berwenang.';end if;
  if p_sender<>p_actor then raise exception 'Penerbitan memerlukan persetujuan pengirim resmi. Nomor belum diterbitkan.';end if;
  p_signer:=p_sender;
  recipient_name:=nullif(btrim(p_recipient_text),'');
 else raise exception 'Jenis surat tidak tersedia.';
 end if;
 if recipient_name is null or length(recipient_name)>500 then raise exception 'Lengkapi Kepada.';end if;
 if t.series_basis='SIGNER_POSITION' then
  if p_signer is null or not app.valid_signer(p_signer) then raise exception 'Pilih penandatangan untuk menentukan seri nomor.';end if;
  pos:=(app.active_assignment(p_signer)).position_id;
 elsif p_signer is not null then raise exception 'Penandatangan seri tidak diperlukan untuk jenis ini.';
 end if;
 select * into s from number_series where letter_type_id=t.id and status='ACTIVE' and ((t.series_basis='SIGNER_POSITION' and position_id=pos) or (t.series_basis='CREATOR_UNIT' and unit_id=a.unit_id)) order by id limit 1;
 if s.id is null then raise exception 'Seri nomor belum tersedia untuk akun ini.';end if;
 yr:=extract(year from v_now at time zone 'Asia/Jakarta');
 select coalesce(max((regexp_match(l.official_number,'^([0-9]{3,})[0-9]{2}[-/]'))[1]::integer),0) into floor_value from letters l where l.letter_type_id=t.id and right(l.official_number,4)=yr::text and ((t.series_basis='CREATOR_UNIT' and l.creator_unit_id=a.unit_id) or (t.series_basis='SIGNER_POSITION' and (app.active_assignment(l.signer_id)).position_id=pos));
 insert into number_counters(series_id,year,last_value) values(s.id,yr,floor_value) on conflict(series_id,year) do update set last_value=greatest(number_counters.last_value,excluded.last_value);
 update number_counters set last_value=last_value+1 where series_id=s.id and year=yr returning last_value into seq;
 select code into unit_code from organizational_units where id=a.unit_id;select code into pos_code from positions where id=pos;
 number:=build_official_number(s.pattern,seq,v_now,unit_code,pos_code,t.code);
 if number !~ '/[0-9]{2}\.[0-9]{4}$' then raise exception 'Seri kategori harus diakhiri periode bulan dan tahun.';end if;
 number:=regexp_replace(number,'/([0-9]{2}\.[0-9]{4})$','/'||category_value||'/\1');
 if exists(select 1 from letters where official_number=number) or exists(select 1 from number_issuances where official_number=number) then raise exception 'Nomor sudah tercatat. Hubungi pengelola seri.';end if;
 insert into manual_number_reservations(owner_id,creator_unit_id,letter_type_id,series_id,reserved_signer_id,reserved_position_id,subject,official_number,year,sequence_number,pattern_snapshot,request_key,standalone,number_metadata,letter_date,recipient_name,status)
 values(p_actor,a.unit_id,t.id,s.id,p_signer,pos,trim(p_subject),number,yr,seq,jsonb_build_object('pattern',s.pattern,'unit',unit_code,'position',pos_code,'type',t.code,'category',category_value)::text,p_key,true,meta,p_date,recipient_name,'COMPLETED') returning * into r;
 insert into audit_logs(actor_id,action,entity_type,entity_id,official_number,metadata) values(p_actor,'STANDALONE_NUMBER_ISSUED','manual_number_reservations',r.id::text,number,jsonb_build_object('series_id',s.id,'year',yr,'sequence_number',seq));
 return r;
end $function$
;
