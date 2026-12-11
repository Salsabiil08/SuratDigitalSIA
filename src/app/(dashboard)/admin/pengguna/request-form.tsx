'use client';
import { useActionState, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Field, Input, Select } from '@/components/ui/field';
import { decideRegistration } from '@/server/actions/registration-admin';
type Choice={id:string;name:string};
export function RequestForm({id,unitId,positionId,units,positions}:{id:string;unitId:string|null;positionId:string|null;units:Choice[];positions:Choice[]}) {
 const [state,action,pending]=useActionState(decideRegistration,{});
 const [decision,setDecision]=useState('');
 return <form action={action} className="space-y-2 pt-2" onSubmit={event=>setDecision((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value')||'')}>
 <input type="hidden" name="requestId" value={id}/>
 <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
  <Field label="Unit Kerja" htmlFor={'unit-'+id}><Select id={'unit-'+id} name="unitId" defaultValue={unitId||''}><option value="">Pilih unit</option>{units.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
  <Field label="Jabatan" htmlFor={'jabatan-'+id}><Select id={'jabatan-'+id} name="positionId" defaultValue={positionId||''}><option value="">Pilih jabatan</option>{positions.map(u=><option key={u.id} value={u.id}>{u.name}</option>)}</Select></Field>
  <Field label="Catatan keputusan" htmlFor={'catatan-'+id} required><Input id={'catatan-'+id} name="note" required minLength={3} maxLength={1000}/></Field>
 </div>
 <div className="flex flex-wrap gap-2">
  <Button type="submit" size="sm" disabled={pending} isLoading={pending&&decision==='APPROVE'} name="action" value="APPROVE">Aktifkan Akun</Button>
  <Button type="submit" size="sm" variant="secondary" disabled={pending} isLoading={pending&&decision==='REJECT'} name="action" value="REJECT">Tolak</Button>
 </div>
 {state.error&&<p role="alert" className="text-red-700 w-full">{state.error}</p>}
 {state.success&&<p role="status" className="text-green-700 w-full">{state.success}</p>}
 </form>;
}
