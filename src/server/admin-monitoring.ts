import { createAdminClient } from '@/lib/supabase/admin';
import { requireSuperAdmin } from '@/server/auth';
import { readSigningReadiness } from '@/server/signing-assets';
import { jakartaDate } from '@/domain/workflow';

export type MonitoringFilters = {from:string;to:string;unit:string;jenis:string;nomor:string;proses:string;detail:string;halaman:number};
export const processLabels:Record<string,string>={
  DRAFT:'Draf',IN_REVIEW:'Menunggu persetujuan',REVISION_REQUESTED:'Perlu revisi',
  REJECTED:'Ditolak',READY_TO_ISSUE:'Siap diberi nomor',NUMBERED:'Bernomor',CANCELLED:'Batal',
};

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const date=(value:string)=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&!Number.isNaN(Date.parse(value))?value:'';
export function monitoringFilters(params:Record<string,string|string[]|undefined>):MonitoringFilters {
  const value=(key:string)=>typeof params[key]==='string'?params[key] as string:'';
  return {from:date(value('from')),to:date(value('to')),unit:uuid.test(value('unit'))?value('unit'):'',
    jenis:['IN','KRE','Tag'].includes(value('jenis'))?value('jenis'):'',
    nomor:['aktif','batal'].includes(value('nomor'))?value('nomor'):'',
    proses:Object.hasOwn(processLabels,value('proses'))?value('proses'):'',
    detail:value('detail')==='proses'?'proses':'',
    halaman:Math.max(1,Math.min(100000,Math.trunc(Number(value('halaman'))||1)))};
}

type Query=PromiseLike<{data:unknown[]|null;error:unknown}>;
async function allRows<T>(fetch:(start:number,end:number)=>Query):Promise<T[]>{
  const rows:T[]=[];
  for(let start=0;;start+=500){
    const result=await fetch(start,start+499);
    if(result.error||!result.data)throw new Error('Data pemantauan belum dapat dimuat.');
    rows.push(...result.data as T[]);
    if(result.data.length<500)return rows;
  }
}

type Unit={id:string;name:string;is_active:boolean;head_assignment_id:string|null};
type Kind={id:string;code:string;name:string;is_active:boolean};
type Letter={id:string;creator_unit_id:string|null;letter_type_id:string;status:string;created_at:string};
type Issue={id:string;letter_id:string|null;series_id:string;official_number:string;issued_at:string|null;status:string};
type Reservation={id:string;letter_id:string|null;official_number:string;creator_unit_id:string;letter_type_id:string;created_at:string;status:string};
type Series={id:string;letter_type_id:string;unit_id:string|null;status:string};
type Entry={id:string;number:string|null;at:string|null;unit:string;type:string;status:string;process:string};
export type ChartPoint={key:string;label:string;value:number};

const tally=(keys:{key:string;label:string}[], values:string[]):ChartPoint[]=>{
  const counts=new Map<string,number>();
  for(const key of values)counts.set(key,(counts.get(key)||0)+1);
  return keys.map(key=>({...key,value:counts.get(key.key)||0})).filter(row=>row.value>0);
};

export async function readAdminMonitoring(filters:MonitoringFilters) {
  const user=await requireSuperAdmin();
  const db=createAdminClient();
  const [units,types,letters,issued,reserved,series,heads,removed,kop,readiness,activity]=await Promise.all([
    allRows<Unit>((a,b)=>db.from('organizational_units').select('id,name,is_active,head_assignment_id').order('id').range(a,b)),
    allRows<Kind>((a,b)=>db.from('letter_types').select('id,code,name,is_active').order('id').range(a,b)),
    allRows<Letter>((a,b)=>db.from('letters').select('id,creator_unit_id,letter_type_id,status,created_at').order('id').range(a,b)),
    allRows<Issue>((a,b)=>db.from('number_issuances').select('id,letter_id,series_id,official_number,issued_at,status').not('official_number','is',null).order('id').range(a,b)),
    allRows<Reservation>((a,b)=>db.from('manual_number_reservations').select('id,letter_id,creator_unit_id,letter_type_id,official_number,created_at,status').order('id').range(a,b)),
    allRows<Series>((a,b)=>db.from('number_series').select('id,letter_type_id,unit_id,status').order('id').range(a,b)),
    allRows<{id:string;profile:{is_active:boolean}|null}>((a,b)=>db.from('user_assignments').select('id,profile:profiles!user_assignments_profile_id_fkey(is_active)').eq('is_active',true)
      .or(`start_date.is.null,start_date.lte.${jakartaDate()}`).or(`end_date.is.null,end_date.gte.${jakartaDate()}`).order('id').range(a,b)),
    allRows<{letter_id:string}>((a,b)=>db.from('audit_logs').select('letter_id').eq('action','BETA_TEST_LETTER_REMOVED').order('id').range(a,b)),
    allRows<{letter_type_id:string;template_variant:string}>((a,b)=>db.from('letter_templates').select('letter_type_id,template_variant').eq('is_active',true).not('template_path','is',null).order('id').range(a,b)),
    readSigningReadiness(user),
    db.from('audit_logs').select('id,action,occurred_at').order('occurred_at',{ascending:false}).order('id').limit(6),
  ]);
  if(activity.error)throw new Error('Aktivitas sistem belum dapat dimuat.');
  const {count:pendingRegistrations,error:registrationError}=await db.from('account_registrations').select('id',{count:'exact',head:true}).eq('status','PENDING');
  if(registrationError)throw new Error('Statistik pendaftaran akun belum dapat dimuat.');
  const unitNames=new Map(units.map(unit=>[unit.id,unit.name]));
  const typeNames=new Map(types.map(type=>[type.code,type.name]));
  const typeCodes=new Map(types.map(type=>[type.id,type.code]));
  const byLetter=new Map(letters.map(letter=>[letter.id,letter]));
  const bySeries=new Map(series.map(item=>[item.id,item]));
  const hidden=new Set(removed.map(row=>row.letter_id));
  const issuedNumbers=new Set(issued.map(row=>row.official_number));
  const history:Entry[]=[
    ...issued.map(row=>{
      const letter=byLetter.get(row.letter_id||'');
      const entrySeries=bySeries.get(row.series_id);
      return {id:row.id,number:row.official_number,at:row.issued_at,unit:letter?.creator_unit_id||entrySeries?.unit_id||'',
        type:typeCodes.get(letter?.letter_type_id||entrySeries?.letter_type_id||'')||'',
        status:row.status==='CANCELLED'?'batal':'aktif',process:letter?.status||''};
    }),
    ...reserved.filter(row=>!issuedNumbers.has(row.official_number)).map(row=>{
      const process=byLetter.get(row.letter_id||'')?.status||'';
      return {id:row.id,number:row.official_number,at:row.created_at,unit:row.creator_unit_id,
        type:typeCodes.get(row.letter_type_id)||'',status:row.status==='CANCELLED'||process==='CANCELLED'?'batal':'aktif',process};
    }),
  ];
  const matches=(row:Entry)=>{
    const day=row.at?jakartaDate(new Date(row.at)):'';
    return (!filters.from||day>=filters.from)&&(!filters.to||!!day&&day<=filters.to)
      &&(!filters.unit||row.unit===filters.unit)&&(!filters.jenis||row.type===filters.jenis);
  };
  const issuance=history.filter(matches).filter(row=>!filters.proses||row.process===filters.proses);
  const filtered=issuance.filter(row=>!filters.nomor||row.status===filters.nomor);
  const numberByLetter=new Map([...reserved,...issued].filter(row=>row.letter_id).map(row=>[row.letter_id,row.official_number]));
  const statusByNumber=new Map(history.map(row=>[row.number,row.status]));
  const processes=letters.filter(row=>!hidden.has(row.id)).map(row=>{
    const number=numberByLetter.get(row.id)||null;
    return {id:row.id,number,at:row.created_at,unit:row.creator_unit_id||'',type:typeCodes.get(row.letter_type_id)||'',
      status:statusByNumber.get(number)||'',process:row.status};
  }).filter(matches).filter(row=>!filters.nomor||row.status===filters.nomor);
  const shownProcesses=processes.filter(row=>!filters.proses||row.process===filters.proses);
  const monthOf=(row:Entry)=>row.at?jakartaDate(new Date(row.at)).slice(0,7):'';
  const monthlyCounts=new Map<string,number>();
  for(const row of filtered){
    const month=monthOf(row);
    if(month)monthlyCounts.set(month,(monthlyCounts.get(month)||0)+1);
  }
  const months=[...monthlyCounts.keys()].sort();
  const trend:ChartPoint[]=[];
  if(months.length){
    const start=new Date(months[0]+'-01T00:00:00Z');
    const last=months[months.length-1]!;
    for(let key=start.toISOString().slice(0,7);key<=last;key=start.toISOString().slice(0,7)){
      trend.push({key,label:key,value:monthlyCounts.get(key)||0});
      start.setUTCMonth(start.getUTCMonth()+1);
    }
  }
  const unitOptions=[...units].sort((a,b)=>a.name.localeCompare(b.name,'id')).map(unit=>({key:unit.id,label:unit.name}));
  const typeOptions=types.map(type=>({key:type.code,label:type.name}));
  const rows=(filters.detail==='proses'?shownProcesses:filtered).sort((a,b)=>(b.at||'').localeCompare(a.at||'')||a.id.localeCompare(b.id));
  const pageSize=5;
  const activeUnits=units.filter(unit=>unit.is_active);
  const activeHeads=new Set(heads.filter(head=>head.profile?.is_active).map(head=>head.id));
  const activeTypes=types.filter(type=>type.is_active);
  return {
    unitOptions,typeOptions,
    kpis:{total:filtered.length,active:filtered.filter(row=>row.status==='aktif').length,
      cancelled:filtered.filter(row=>row.status==='batal').length,pendingRegistrations:pendingRegistrations??0},
    trend,
    composition:tally([...typeOptions,{key:'',label:'Tanpa jenis'}],filtered.map(row=>row.type)),
    units:tally([...unitOptions,{key:'',label:'Tanpa unit'}],filtered.map(row=>row.unit)).sort((a,b)=>b.value-a.value),
    process:tally(Object.entries(processLabels).map(([key,label])=>({key,label})),shownProcesses.map(row=>row.process)),
    readiness:[
      {label:'Kop Surat',summary:(()=>{const required=activeTypes.flatMap(type=>type.code==='IN'?[`${type.id}:STANDARD`,`${type.id}:WITH_DISPOSITION`]:[`${type.id}:STANDARD`]);const complete=new Set(kop.map(row=>`${row.letter_type_id}:${row.template_variant||'STANDARD'}`));return `${required.filter(key=>complete.has(key)).length}/${required.length} varian kop aktif (termasuk internal dengan disposisi)`;})(),href:'/admin/master-surat'},
      {label:'Tanda Tangan',summary:`${readiness.signers.filter(signer=>signer.updated_at).length}/${readiness.signers.length} pejabat berwenang memiliki TTD`,href:'/master-pengesahan'},
      {label:'Stempel (opsional)',summary:readiness.stamps.some(stamp=>stamp.is_active)?'Stempel aktif (tidak wajib)':'Belum aktif (tidak wajib)',href:'/master-pengesahan?tab=stempel'},
      {label:'Seri Penomoran',summary:`${activeTypes.filter(type=>series.some(row=>row.letter_type_id===type.id&&row.status==='ACTIVE')).length}/${activeTypes.length} jenis memiliki seri penomoran aktif`,href:'/admin/seri'},
      {label:'Struktur Organisasi',summary:`${activeUnits.filter(unit=>unit.head_assignment_id&&activeHeads.has(unit.head_assignment_id)).length}/${activeUnits.length} unit aktif memiliki kepala berwenang`,href:'/admin/organisasi'},
    ],
    activity:activity.data||[],
    rows:rows.slice(0,pageSize).map(row=>({
      ...row,date:row.at?jakartaDate(new Date(row.at)).split('-').reverse().join('/'):'—',
      unitName:unitNames.get(row.unit)||'—',typeName:typeNames.get(row.type)||'—',
      label:filters.detail==='proses'?processLabels[row.process]||row.process:row.status==='batal'?'Batal':'Aktif',
    })),
  };
}
export type AdminMonitoringData=Awaited<ReturnType<typeof readAdminMonitoring>>;
