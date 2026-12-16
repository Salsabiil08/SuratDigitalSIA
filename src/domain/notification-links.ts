/** Tautan navigasi tidak memberi hak baca. Halaman/API selalu mengecek Auth/RLS. */
export function notificationHref(item:{registration_id?:string|null;letter_id?:string|null;disposition_id?:string|null;event_type?:string}){
 if(item.registration_id&&item.event_type==='ACCOUNT_REGISTRATION_REQUESTED')return '/admin/pengguna#pengajuan-'+encodeURIComponent(item.registration_id);
 if(item.disposition_id)return '/disposisi?tugas='+encodeURIComponent(item.disposition_id);
 if(item.letter_id&&item.event_type?.startsWith('CANCELLATION_'))return `/surat/${encodeURIComponent(item.letter_id)}?bagian=pembatalan#cancellation`;
 if(item.letter_id){const origin=item.event_type==='INTERNAL_SENT'?'?asal=kotak-masuk':item.event_type==='INTERNAL_RECEIVED'?'?asal=kotak-keluar':'';return`/surat/${encodeURIComponent(item.letter_id)}${origin}`;}
 return'/notifikasi';
}

export function notificationId(value: unknown) {
 return typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value) ? value : null;
}

export function notificationEntryHref(id: string) {
 const validId = notificationId(id);
 return validId ? '/buka-notifikasi/' + validId : '/notifikasi';
}
