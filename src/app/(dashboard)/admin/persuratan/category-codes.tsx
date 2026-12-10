'use client';
import {useState} from 'react';
import {Button} from '@/components/ui/button';
import {Card} from '@/components/ui/card';
import {Field,Input} from '@/components/ui/field';
import {MasterDialog,type SaveMaster} from '@/components/master/management';

type Row={id:string;name:string;numbering_code:string|null};
export function CategoryCodes({rows,save}:{rows:Row[];save:SaveMaster}) {
  const [selected,setSelected]=useState<Row|null>(null);
  return <Card className="overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead className="bg-neutral-100"><tr>{['Kategori Surat','Kode Penomoran','Aksi'].map(label=><th key={label} scope="col" className="px-4 py-3">{label}</th>)}</tr></thead>
      <tbody>{rows.map(row=><tr key={row.id} className="border-t"><td className="px-4 py-2">{row.name}</td><td className="px-4 py-2">{row.numbering_code}</td><td className="px-4 py-2"><Button size="sm" variant="secondary" onClick={()=>setSelected(row)}>Edit</Button></td></tr>)}</tbody>
    </table>
    {selected&&<MasterDialog title={'Edit kode '+selected.name} close={()=>setSelected(null)} save={save}>
      <input type="hidden" name="id" value={selected.id}/>
      <Field label="Kode Penomoran" htmlFor="numbering-code" required>
        <Input id="numbering-code" name="numberingCode" pattern="[A-Za-z]{3}" maxLength={3} required defaultValue={selected.numbering_code||''}/>
      </Field>
    </MasterDialog>}
  </Card>;
}
