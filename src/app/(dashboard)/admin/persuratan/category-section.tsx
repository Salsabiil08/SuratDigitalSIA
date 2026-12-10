import {revalidatePath} from 'next/cache';
import {requireSuperAdmin} from '@/server/auth';
import {createAdminClient} from '@/lib/supabase/admin';
import {CategoryCodes} from './category-codes';

async function saveCode(form:FormData) {
  'use server';
  await requireSuperAdmin();
  const code=String(form.get('numberingCode')||'').trim().toUpperCase();
  if(!/^[A-Z]{3}$/.test(code))return {error:'Gunakan tiga huruf untuk kode kategori.'};
  const {error,data}=await createAdminClient().from('document_categories').update({numbering_code:code})
    .eq('id',String(form.get('id')||'')).in('code',['PERMOHONAN','PEMBERITAHUAN','LAPORAN']).select('id').maybeSingle();
  if(error||!data)return {error:error?.code==='23505'?'Kode kategori sudah digunakan.':'Kode kategori belum dapat disimpan.'};
  revalidatePath('/admin/persuratan');
  return {};
}

export async function CategorySection() {
  const {data,error}=await createAdminClient().from('document_categories').select('id,name,numbering_code')
    .in('code',['PERMOHONAN','PEMBERITAHUAN','LAPORAN']).order('name');
  if(error)return <p role="alert">Kategori Surat belum dapat dimuat.</p>;
  return <CategoryCodes rows={data||[]} save={saveCode}/>;
}
