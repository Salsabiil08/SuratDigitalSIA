'use client';

import { useState } from 'react';
import { MasterDialog, MasterTable, type SaveMaster } from '@/components/master/management';
import { Field, Input, Select } from '@/components/ui/field';

type Bank = {id:string;code:string|null;name:string;is_active:boolean};

export function BankManagement({banks,saveBank}: {banks:Bank[];saveBank:SaveMaster}) {
  const [bank,setBank]=useState<Bank|'new'|null>(null);
  return <>
    <MasterTable rows={banks} numbered columns={[
      {label:'Kode Bank',value:row=>row.code||'—'},
      {label:'Nama Bank',value:row=>row.name},
    ]} searchText={row=>`${row.code||''} ${row.name}`} searchLabel="Cari kode atau nama bank"
      addLabel="Tambah Bank" onAdd={()=>setBank('new')} onEdit={setBank}/>
    {bank&&<MasterDialog title={bank==='new'?'Tambah Bank':'Edit Bank'} close={()=>setBank(null)} save={saveBank}>
      <input type="hidden" name="id" value={bank==='new'?'':bank.id}/>
      <Field label="Kode Bank" htmlFor="bank-code" required><Input id="bank-code" name="kode" defaultValue={bank==='new'?'':bank.code||''} maxLength={30} required/></Field>
      <Field label="Nama Bank" htmlFor="bank-name" required><Input id="bank-name" name="nama" defaultValue={bank==='new'?'':bank.name} maxLength={150} required/></Field>
      <Field label="Status Bank" htmlFor="bank-status"><Select id="bank-status" name="status" defaultValue={bank==='new'||bank.is_active?'active':'inactive'}><option value="active">Aktif</option><option value="inactive">Nonaktif</option></Select></Field>
    </MasterDialog>}
  </>;
}
