'use client';

import { useState } from 'react';
import { MasterDialog, type SaveMaster } from '@/components/master/management';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';

export function StampForm({replace,save}:{replace:boolean;save:SaveMaster}) {
  const [open,setOpen]=useState(false);
  return <>
    <Button type="button" size="sm" onClick={()=>setOpen(true)}>{replace?'Ganti Stempel':'Unggah Stempel'}</Button>
    {open&&<MasterDialog title={replace?'Ganti Stempel Perusahaan':'Unggah Stempel Perusahaan'} close={()=>setOpen(false)} save={save} submit="Simpan dan Aktifkan">
      <Field label="Berkas stempel PNG" htmlFor="company-stamp" required hint="Maksimal 512 KB.">
        <Input id="company-stamp" type="file" name="image" accept="image/png" required/>
      </Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="activate" value="1" required/>Aktifkan versi ini untuk pengesahan berikutnya.</label>
    </MasterDialog>}
  </>;
}
