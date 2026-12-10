'use client';
import {useId,useState} from 'react';

const months=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
export function RegisterPeriodPicker({kind,initial,years=[]}:{kind:'bulan'|'tahun';initial:number|null;years?:number[]}) {
  const id=useId();
  const [value,setValue]=useState(initial);
  const [open,setOpen]=useState(false);
  const options=kind==='bulan'?months.map((label,index)=>({label,value:index+1})):years.map(year=>({label:String(year),value:year}));
  const all=kind==='bulan'?'Semua bulan':'Semua tahun';
  const choose=(next:number|null)=>{setValue(next);setOpen(false);document.getElementById(id)?.focus();};
  return <div className="relative min-w-0" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setOpen(false);}} onKeyDown={e=>{if(e.key==='Escape'){setOpen(false);document.getElementById(id)?.focus();}}}>
    <input type="hidden" name={kind} value={value??''}/>
    <button id={id} type="button" aria-expanded={open} aria-controls={id+'-options'} className="flex h-9 w-full items-center justify-between rounded-lg border border-[#C9C9C3] bg-white px-3 text-left text-xs" onClick={()=>setOpen(!open)}>
      {options.find(option=>option.value===value)?.label||all}<span aria-hidden="true">▾</span>
    </button>
    {open&&<div id={id+'-options'} role="group" aria-label={kind==='bulan'?'Pilih bulan':'Pilih tahun'} className="absolute left-0 top-full z-20 mt-1 w-52 rounded-xl border bg-white p-2 shadow-lg">
      <button className="mb-1 w-full rounded p-2 text-xs hover:bg-red-50" type="button" aria-pressed={value===null} onClick={()=>choose(null)}>{all}</button>
      <div className="grid grid-cols-3 gap-1">{options.map(option=><button className="rounded px-1 py-2 text-xs hover:bg-red-50 aria-pressed:bg-red-100 aria-pressed:text-brand-red" type="button" key={option.value} aria-pressed={option.value===value} onClick={()=>choose(option.value)}>{option.label}</button>)}</div>
    </div>}
  </div>;
}
