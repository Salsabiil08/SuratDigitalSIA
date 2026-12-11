'use client';

import { NewPaymentAccountFields } from '@/components/master/new-payment-account-fields';
import { Button } from '@/components/ui/button';
import { legacyPaymentAccount } from '@/domain/payment-account-catalog';
import { useState } from 'react';
import { MasterDialog, MasterTable, type SaveMaster } from '@/components/master/management';
import { Field, Input, Select } from '@/components/ui/field';

type Bank = {id:string;code:string|null;name:string;is_active:boolean};

export function BankManagement({banks,saveBank,saveAccount}: {banks:Bank[];saveBank:SaveMaster;saveAccount?:SaveMaster}) {
  const [bank,setBank]=useState<Bank|'new'|null>(null);
  const [addAccount,setAddAccount]=useState(false);
  return <>
    {saveAccount&&<Button type="button" variant="secondary" onClick={()=>setAddAccount(true)}>Tambah Rekening</Button>}
    {addAccount&&saveAccount&&<MasterDialog title="Tambah Rekening" submit="Simpan ke Master Rekening" close={()=>setAddAccount(false)}
      save={saveAccount}>
      <NewPaymentAccountFields banks={banks.filter(row=>row.is_active).map(row=>({...row,name:legacyPaymentAccount(row)?.bankName??row.name}))}/>
    </MasterDialog>}
    <MasterTable rows={banks} numbered columns={[
      {label:'Kode Bank',value:row=>row.code||'Tidak tersedia'},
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
