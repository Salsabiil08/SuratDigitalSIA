import { isRetiredBetaAccount } from '@/domain/retired-beta-accounts';
import { requireSuperAdmin } from '@/server/auth';
import { createAdminClient } from '@/lib/supabase/admin';
import { registrationOptions } from '@/server/registration';
import { RequestForm } from './request-form';
export const dynamic='force-dynamic';
export default async function UsersPage(){
 await requireSuperAdmin();
 const db=createAdminClient();
 const [requests,users,options]=await Promise.all([
 db.from('account_registrations').select('id,profile_id,requested_unit_id,requested_position_id,created_at').eq('status','PENDING').order('created_at'),
 db.from('profiles').select('id,full_name,email,is_active,system_role').order('full_name'),
 registrationOptions()]);
 if(requests.error||users.error||options.error) return <p role="alert">Daftar pengguna gagal dimuat. Silakan coba kembali.</p>;
 const visibleUsers=users.data?.filter(user=>!isRetiredBetaAccount(user));
 return <div className="space-y-3"><h1 className="text-xl font-bold">Akun Pengguna</h1>
 <section className="bg-white rounded-xl p-3 sm:p-4"><h2 className="font-semibold text-sm">Pendaftaran Menunggu Pemeriksaan</h2>
 <p className="mt-1 text-xs text-gray-600">Periksa identitas, unit, dan jabatan sebelum aktivasi. Hak penandatangan dan mandat pemeriksa diatur terpisah.</p>
 {!requests.data?.length&&<p className="mt-2 text-xs">Tidak ada pendaftaran yang menunggu.</p>}
 {requests.data?.map(r=>{const u=users.data?.find(u=>u.id===r.profile_id);return <article id={`pengajuan-${r.id}`} key={r.id} className="scroll-mt-24 border-t py-4 mt-4"><h3 className="font-semibold">{u?.full_name}</h3><p>{u?.email}</p><RequestForm id={r.id} unitId={r.requested_unit_id} positionId={r.requested_position_id} units={options.units} positions={options.positions}/></article>;})}</section>
 <section className="bg-white rounded-xl p-3 sm:p-4"><h2 className="font-semibold text-sm">Daftar Pengguna</h2><div className="mt-2 max-w-full overflow-x-auto" role="region" aria-label="Tabel daftar pengguna" tabIndex={0}><table className="w-full min-w-[520px] table-fixed text-left text-xs leading-tight"><thead><tr><th scope="col" className="w-[36%] py-1.5">Nama</th><th scope="col" className="w-[45%] py-1.5">Email</th><th scope="col" className="py-1.5">Status</th></tr></thead><tbody>{visibleUsers?.map(u=><tr key={u.id} className="border-t"><td className="py-1.5 pr-2 [overflow-wrap:anywhere]">{u.full_name}</td><td className="py-1.5 pr-2 [overflow-wrap:anywhere]">{u.email}</td><td className="py-1.5 [overflow-wrap:anywhere]">{u.is_active?'Aktif':'Belum aktif'}</td></tr>)}</tbody></table></div></section></div>;
}
