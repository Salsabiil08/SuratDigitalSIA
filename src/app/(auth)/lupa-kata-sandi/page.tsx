import {RecoveryForm} from './recovery-form';

export default async function Page({searchParams}:{searchParams:Promise<{status?:string}>}) {
  return <RecoveryForm invalid={(await searchParams).status==='tautan'}/>;
}
