import { redirect } from 'next/navigation';
import { canCancelTakenNumber } from '@/server/actions/manual-numbers';
import { getWorkflowOptions } from '@/server/actions/workflow';
import { readManualNumbers } from '@/server/manual-numbers';
import { TakeNumberForm } from '@/components/letters/take-number-form';
import { TakenNumber } from '@/components/letters/taken-number';
import { RecoveryState } from '@/components/ui/recovery-state';

export default async function Page({searchParams}:{searchParams:Promise<{nomor?:string}>}) {
 const {nomor}=await searchParams;
 if(nomor){
  const [reservation]=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(nomor)?await readManualNumbers(nomor):[];
  if(!reservation)return <RecoveryState title="Nomor tidak tersedia" message="Buka nomor milik akun Anda." href="/surat/ambil-nomor" label="Kembali"/>;
  if(reservation.letter_id)redirect('/surat/'+reservation.letter_id);
  return <TakenNumber id={reservation.id} canCancel={!!reservation.standalone&&reservation.status==='COMPLETED'&&await canCancelTakenNumber(reservation.id)} number={reservation.official_number} cancelled={reservation.status==='CANCELLED'}/>;
 }
 try {
  const options=await getWorkflowOptions();
  if(!options.user.position || !options.user.unit)throw new Error('Akun tidak memiliki penugasan aktif.');
  return <TakeNumberForm options={options}/>;
 }catch(error){
  return <RecoveryState title="Formulir tidak dapat dibuka" message={error instanceof Error?error.message:'Coba kembali.'} href="/surat" label="Kembali ke Surat Saya"/>;
 }
}
