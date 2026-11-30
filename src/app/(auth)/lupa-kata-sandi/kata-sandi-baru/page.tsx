import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {recoveryCookie} from '@/server/recovery-session';
import {RecoveryForm} from '../recovery-form';

export default async function Page() {
  if(!(await cookies()).has(recoveryCookie))redirect('/lupa-kata-sandi?status=tautan');
  return <RecoveryForm reset/>;
}
