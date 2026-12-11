import { isRetiredBetaAccount } from '@/domain/retired-beta-accounts';
import { displayPositionTitle, hasOrganizationSuffix } from '@/domain/person-identity';
import { jakartaDate } from '@/domain/workflow';
import { getCurrentUser, requireSuperAdmin } from '@/server/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { registrationOptions } from '@/server/registration';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { AccessDenied } from '@/components/ui/access-denied';
import { PageHeader } from '@/components/ui/page-header';
import { Card } from '@/components/ui/card';
import { RequestForm } from './request-form';
import { UsersClient, type AccountRow } from './users-client';

export const dynamic='force-dynamic';

async function saveUser(form:FormData) {
 'use server';
 const actor=await requireSuperAdmin();
 const name=String(form.get('name')||'').trim();
 if(!name||name.length>150)return {error:'Isi nama lengkap pengguna.'};
 const options=await registrationOptions();
 if(options.error)return {error:'Struktur organisasi belum dapat dimuat.'};
 if(hasOrganizationSuffix(name,options.positions,options.units))return {error:'Isi nama lengkap tanpa jabatan atau unit.'};
 const status=form.get('status');
 if(status!==null&&status!=='active'&&status!=='inactive')return {error:'Status akun tidak valid.'};
 const {error}=await createAdminClient().rpc('manage_siadocs_user',{
  p_actor:actor.id,p_profile:String(form.get('id')||''),p_name:name,p_active:status===null?null:status==='active',
 });
 if(error)return {error:error.message};
 revalidatePath('/admin/pengguna');
 return {};
}

export default async function UsersPage(){
 const actor=await getCurrentUser();
 if(!actor?.isActive)redirect('/login');
 if(!actor.isSuperAdmin)return <AccessDenied/>;
 const db=createAdminClient();
 const [requests,users,assignments,options]=await Promise.all([
  db.from('account_registrations').select('id,profile_id,requested_unit_id,requested_position_id,created_at',{count:'exact'}).eq('status','PENDING').order('created_at'),
  db.from('profiles').select('id,full_name,email,is_active,system_role').order('full_name'),
  db.from('user_assignments').select('id,profile_id,start_date,end_date,position:positions(id,code,name,is_active),unit:organizational_units(id,name,is_active)')
    .eq('is_active',true).order('start_date',{ascending:false,nullsFirst:false}).order('id'),
  registrationOptions(),
 ]);
 if(requests.error||users.error||assignments.error||options.error)return <p role="alert">Daftar pengguna gagal dimuat. Silakan coba kembali.</p>;
 const today=jakartaDate();
 const byProfile=new Map((users.data||[]).map(user=>[user.id,user]));
 const pending=new Set((requests.data||[]).map(row=>row.profile_id));
 type Assigned={profile_id:string;start_date:string|null;end_date:string|null;position:{id:string;code:string;name:string;is_active:boolean}|null;unit:{id:string;name:string;is_active:boolean}|null};
 const current=new Map<string,Assigned>();
 for(const row of (assignments.data||[]) as unknown as Assigned[]){
  if(!current.has(row.profile_id)&&(!row.start_date||row.start_date<=today)&&(!row.end_date||row.end_date>=today)&&row.position?.is_active&&row.unit?.is_active)current.set(row.profile_id,row);
 }
 const rows:AccountRow[]=(users.data||[]).filter(user=>!isRetiredBetaAccount(user)).map(user=>{
  const assignment=current.get(user.id);
  const company=['DIR','GM'].includes(assignment?.position?.code||'');
  const admin=user.system_role==='SUPER_ADMIN';
  return {...user,isAdmin:admin,pending:pending.has(user.id),canActivate:!!assignment&&!pending.has(user.id),
    position:admin?'Super Admin':assignment?.position?displayPositionTitle(assignment.position.name,assignment.position.code):'Belum ditetapkan',
    positionId:admin?'admin':assignment?.position?.id||'',
    unit:admin?'Administrasi Sistem':company?'Tingkat Perusahaan':assignment?.unit?.name||'Belum ditetapkan',
    unitId:admin?'':company?'company':assignment?.unit?.id||''};
 });
 return <div className="min-w-0 space-y-4">
  <PageHeader title="Akun Pengguna"/>
  <Card className="space-y-3 p-4 sm:p-5">
   <h2 className="text-sm font-semibold">Pendaftaran Menunggu Pemeriksaan ({requests.count??0})</h2>
   {!requests.data?.length&&<p className="text-sm text-neutral-600">Tidak ada pendaftaran yang menunggu.</p>}
   {requests.data?.map(r=>{const user=byProfile.get(r.profile_id);return <article id={'pengajuan-'+r.id} key={r.id} className="scroll-mt-24 space-y-1 border-t pt-3">
    <h3 className="font-semibold">{user?.full_name}</h3><p className="break-words text-sm">{user?.email}</p>
    <RequestForm id={r.id} unitId={r.requested_unit_id} positionId={r.requested_position_id} units={options.units} positions={options.positions}/>
   </article>;})}
  </Card>
  <h2 className="text-sm font-semibold">Daftar Pengguna</h2>
  <UsersClient rows={rows} positions={options.positions} units={[{id:'company',name:'Tingkat Perusahaan'},...options.units]} selfId={actor.id} save={saveUser}/>
 </div>;
}
