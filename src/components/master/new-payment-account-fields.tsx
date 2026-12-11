'use client';

import { useId } from 'react';
import { Field, Input } from '@/components/ui/field';
import { normalizeBankName } from '@/domain/payment-account-catalog';

export function NewPaymentAccountFields({banks}:{
  banks:{id:string;name:string}[];
}) {
  const id=useId();
  const names=new Map<string,string>();
  for(const bank of banks){
    const name=normalizeBankName(bank.name);
    if(name&&!names.has(name.toLowerCase()))names.set(name.toLowerCase(),name);
  }
  return <>
    <Field label="Nama Bank" htmlFor={id+'-bank'} required>
      <Input id={id+'-bank'} name="bankName" list={id+'-banks'} maxLength={150}
        autoComplete="off" required/>
      <datalist id={id+'-banks'}>{[...names].map(([key,name])=><option key={key} value={name}/>)}</datalist>
    </Field>
    <Field label="Nama Pemilik Rekening" htmlFor={id+'-holder'} required>
      <Input id={id+'-holder'} name="holder" maxLength={500} required/>
    </Field>
    <Field label="Nomor Rekening" htmlFor={id+'-number'} required>
      <Input id={id+'-number'} name="account" inputMode="numeric" pattern="[0-9]+" maxLength={100} required/>
    </Field>
  </>;
}
