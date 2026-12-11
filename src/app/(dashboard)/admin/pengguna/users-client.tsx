'use client';

import {useState} from 'react';
import {MasterDialog,MasterTable,type SaveMaster} from '@/components/master/management';
import {Field,Input,Select} from '@/components/ui/field';

type Option={id:string;name:string};
export type AccountRow={id:string;full_name:string;email:string;is_active:boolean;position:string;positionId:string;unit:string;unitId:string;canActivate:boolean;pending:boolean;isAdmin:boolean};

export function UsersClient({rows,positions,units,save,selfId}:{rows:AccountRow[];positions:Option[];units:Option[];save:SaveMaster;selfId:string}){
 const [position,setPosition]=useState('');
 const [unit,setUnit]=useState('');
 const [selected,setSelected]=useState<AccountRow|null>(null);
 return <>
  <MasterTable rows={rows} numbered searchLabel="Cari nama atau email" searchText={row=>row.full_name+' '+row.email}
   filterRow={row=>(!position||row.positionId===position)&&(!unit||row.unitId===unit)}
   filters={<>
    <Select aria-label="Filter jabatan" value={position} onChange={e=>setPosition(e.target.value)} className="sm:w-48">
      <option value="">Semua jabatan</option>{positions.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}<option value="admin">Super Admin</option>
    </Select>
    <Select aria-label="Filter unit" value={unit} onChange={e=>setUnit(e.target.value)} className="sm:w-40">
      <option value="">Semua unit</option>{units.map(o=><option key={o.id} value={o.id}>{o.name}</option>)}
    </Select>
   </>}
   columns={[
    {label:'Nama',value:row=>row.full_name},{label:'Email',value:row=>row.email},
    {label:'Jabatan',value:row=>row.position},{label:'Unit Kerja',value:row=>row.unit},
   ]} onEdit={setSelected}/>
  {selected&&<MasterDialog title="Edit Akun Pengguna" close={()=>setSelected(null)} save={save}>
    <input type="hidden" name="id" value={selected.id}/>
    <Field label="Nama" htmlFor="account-name" required><Input id="account-name" name="name" defaultValue={selected.full_name} required maxLength={150}/></Field>
    <Field label="Email" htmlFor="account-email"><Input id="account-email" value={selected.email} readOnly/></Field>
    <Field label="Jabatan" htmlFor="account-position"><Input id="account-position" value={selected.position} readOnly/></Field>
    <Field label="Unit Kerja" htmlFor="account-unit"><Input id="account-unit" value={selected.unit} readOnly/></Field>
    <Field label="Status" htmlFor="user-status">
      <Select id="user-status" name="status" defaultValue={selected.is_active?'active':'inactive'} disabled={selected.id===selfId||selected.pending||selected.isAdmin}>
        <option value="active" disabled={!selected.canActivate&&!selected.is_active}>Aktif</option><option value="inactive">Nonaktif</option>
      </Select>
    </Field>
  </MasterDialog>}
 </>;
}
