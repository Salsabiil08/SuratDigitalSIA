'use client';

import { useState, type FormEvent } from 'react';
import { ActionNotice } from '@/components/ui/action-notice';
import { Button } from '@/components/ui/button';
import { Field, Input } from '@/components/ui/field';

type SaveResult = {error?: string};

export function PersonalAssetForm({kind,label,hasAsset,save}:{
  kind:string;
  label:string;
  hasAsset:boolean;
  save:(form:FormData)=>Promise<SaveResult>;
}) {
  const [pending,setPending]=useState(false);
  const [notice,setNotice]=useState<{kind:'error'|'success'; message:string}>();

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(pending)return;
    const form=event.currentTarget;
    const data=new FormData(form);
    const file=data.get('image');
    setNotice(undefined);
    if(!(file instanceof File)||!file.size||file.size>512*1024){
      setNotice({kind:'error',message:'Pilih gambar PNG maksimal 512 KB.'});
      return;
    }
    setPending(true);
    try {
      const result=await save(data);
      if(result.error){
        setNotice({kind:'error',message:result.error});
        return;
      }
      form.reset();
      setNotice({kind:'success',message:`${label} berhasil disimpan.`});
    } catch {
      setNotice({kind:'error',message:'Penyimpanan belum dapat dikonfirmasi. Muat ulang halaman sebelum mencoba lagi.'});
    } finally {
      setPending(false);
    }
  }

  return <form onSubmit={submit} className="space-y-3">
    <input type="hidden" name="kind" value={kind}/>
    <Field label={label} htmlFor={kind} hint="Gunakan gambar PNG maksimal 512 KB.">
      <Input id={kind} name="image" type="file" accept="image/png" required/>
    </Field>
    <Button type="submit" isLoading={pending}>{hasAsset?'Ganti':'Simpan'} {label}</Button>
    {notice&&<ActionNotice kind={notice.kind} eventKey={notice}>{notice.message}</ActionNotice>}
  </form>;
}
