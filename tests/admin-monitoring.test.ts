import { expect, it, vi } from 'vitest';

const source = vi.hoisted(() => ({tables: {} as Record<string,unknown[]>,auth:vi.fn()}));
vi.mock('@/server/auth',()=>({requireSuperAdmin:source.auth}));
vi.mock('next/navigation',()=>({useRouter:()=>({push:vi.fn()})}));
vi.mock('@/server/signing-assets',()=>({readSigningReadiness:async()=>({signers:[],stamps:[]})}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({
  from: (table:string) => {
    const result={data:source.tables[table]||[],error:null};
    const query={select:()=>query,order:()=>query,not:()=>query,eq:()=>query,or:()=>query,
      range:async()=>result,limit:async()=>result};
    if(table==='account_registrations')return {select:()=>({eq:async()=>({count:(source.tables[table]||[]).length,error:null})})};
    return query;
  },
})}));
import { renderToStaticMarkup } from 'react-dom/server';
import { AdminMonitoringDashboard } from '../src/app/(dashboard)/admin-monitoring-dashboard';
import { monitoringFilters, readAdminMonitoring } from '../src/server/admin-monitoring';

it('matches register numbering, keeps history numbered, and drills down with the applied filters',async()=>{
  source.auth.mockResolvedValue({id:'admin',isSuperAdmin:true});
  const unit='f0000000-0000-0000-0000-000000000001';
  source.tables={
    organizational_units:[{id:unit,name:'Finance',is_active:true,head_assignment_id:null}],
    letter_types:[{id:'type',code:'Tag',name:'Pengantar Tagihan',is_active:true}],
    letters:[
      {id:'l1',letter_type_id:'type',creator_unit_id:unit,status:'CANCELLED',created_at:'2026-11-01T01:00:00Z'},
      {id:'l2',letter_type_id:'type',creator_unit_id:unit,status:'IN_REVIEW',created_at:'2026-11-02T01:00:00Z'},
      {id:'removed',letter_type_id:'type',creator_unit_id:unit,status:'IN_REVIEW',created_at:'2026-11-02T01:00:00Z'},
    ],
    number_issuances:[{id:'n1',letter_id:'l1',official_number:'002',status:'CANCELLED',issued_at:'2026-11-03T01:00:00Z'}],
    manual_number_reservations:[
      {id:'m1',letter_id:'l1',official_number:'002',letter_type_id:'type',creator_unit_id:unit,status:'BOUND',created_at:'2026-11-01T01:00:00Z'},
      {id:'m2',letter_id:null,official_number:'003',letter_type_id:'type',creator_unit_id:unit,status:'RESERVED',created_at:'2026-11-02T18:00:00Z'},
    ],
    audit_logs:[{letter_id:'removed'}],
    account_registrations:[{id:'r1'},{id:'r2'}],
  };
  const result=await readAdminMonitoring(monitoringFilters({unit,jenis:'Tag',from:'2026-11-01',to:'2026-11-30'}));
  expect(result.kpis).toEqual({total:2,active:1,cancelled:1,pendingRegistrations:2});
  expect(result.readiness.find(row=>row.label==='Kop Surat')?.summary).toContain('0/1 varian');
  expect(result.rows.map(row=>row.number)).toEqual(['002','003']);
  const pending=await readAdminMonitoring(monitoringFilters({jenis:'Tag',proses:'IN_REVIEW',detail:'proses'}));
  expect(pending.rows.map(row=>row.number)).toEqual(['002','003']);
  const empty=await readAdminMonitoring(monitoringFilters({jenis:'KRE'}));
  expect(empty.rows).toEqual([]);
  expect(empty.trend).toEqual([]);
  expect(empty.kpis.pendingRegistrations).toBe(2);
  expect(empty.readiness).toEqual(result.readiness);
});

it('requires Super Admin before reading cross-unit data',async()=>{
  source.auth.mockRejectedValueOnce(new Error('Akses ditolak'));
  await expect(readAdminMonitoring(monitoringFilters({}))).rejects.toThrow('Akses ditolak');
});

it('shows at most five newest numbered entries without pagination',async()=>{
  source.auth.mockResolvedValue({id:'admin',isSuperAdmin:true});
  source.tables={
    account_registrations:[],organizational_units:[],
    letter_types:[{id:'type',code:'IN',name:'Internal',is_active:true}],
    letters:[{id:'letter',letter_type_id:'type',creator_unit_id:null,status:'NUMBERED'}],number_series:[],
    user_assignments:[],letter_templates:[],audit_logs:[],manual_number_reservations:[],
    number_issuances:Array.from({length:9},(_,index)=>({id:'n'+index,letter_id:index===8?null:'letter',official_number:String(index),issued_at:`2026-12-${String(index+1).padStart(2,'0')}T01:00:00Z`,status:'ISSUED'})),
  };
  const result=await readAdminMonitoring(monitoringFilters({}));
  expect(result.kpis.total).toBe(8);
  expect(result.rows).toHaveLength(5);
  expect(result.rows.map(row=>row.number)).toEqual(['7','6','5','4','3']);
  const html=renderToStaticMarkup(await AdminMonitoringDashboard({params:{jenis:'IN',halaman:'2'}}));
  expect(html).toContain('href="/admin/pengguna"');
  expect(html).toContain('href="/register-nomor?jenis=IN"');
  expect(html.match(/<tr\b/g)).toHaveLength(6);
  expect(html).not.toContain('halaman=');
  expect(html).not.toContain('Status Proses Surat');
});
