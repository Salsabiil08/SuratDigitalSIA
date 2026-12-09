'use client';

import { useState } from 'react';
import { Field, Input, Select } from '@/components/ui/field';

export function NewPaymentAccountFields({banks,initialBank=''}:{
  banks:{id:string;name:string}[];
  initialBank?:string;
}) {
  const [bank,setBank]=useState(initialBank);
  return <>
    <Field label="Bank" htmlFor="new-account-bank" required>
      <Select id="new-account-bank" name="bank" required value={bank} onChange={event=>setBank(event.target.value)}>
        <option value="" disabled>Pilih bank aktif</option>
        <option value="new">Tambah Bank Baru</option>
        {banks.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
      </Select>
    </Field>
    {bank==='new'&&<Field label="Nama bank baru" htmlFor="new-account-bank-name" required>
      <Input id="new-account-bank-name" name="bankName" maxLength={150} required/>
    </Field>}
    <Field label="Nama pemilik" htmlFor="new-account-holder" required>
      <Input id="new-account-holder" name="holder" maxLength={500} required/>
    </Field>
    <Field label="Nomor rekening" htmlFor="new-account-number" required>
      <Input id="new-account-number" name="account" inputMode="numeric" pattern="[0-9]+" maxLength={100} required/>
    </Field>
  </>;
}
