import { expect, it, vi } from 'vitest';

const source = vi.hoisted(() => ({tables: {} as Record<string,unknown[]>,auth:vi.fn()}));
vi.mock('@/server/auth',()=>({requireSuperAdmin:source.auth}));
vi.mock('@/server/signing-assets',()=>({readSigningReadiness:async()=>({signers:[],stamps:[]})}));
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({
  from: (table:string) => {
    const result={data:source.tables[table]||[],error:null};
    const query={select:()=>query,order:()=>query,not:()=>query,eq:()=>query,or:()=>query,
      range:async()=>result,limit:async()=>result};
    return query;
  },
})}));
import { monitoringFilters, readAdminMonitoring } from '../src/server/admin-monitoring';

it('matches register numbering, excludes removed letters from process totals, and drills down with the applied filters',async()=>{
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
  };
  const result=await readAdminMonitoring(monitoringFilters({unit,jenis:'Tag',from:'2026-11-01',to:'2026-11-30'}));
  expect(result.kpis).toEqual({total:2,active:1,cancelled:1,pending:1});
  expect(result.rows.map(row=>row.number)).toEqual(['002','003']);
  const pending=await readAdminMonitoring(monitoringFilters({jenis:'Tag',proses:'IN_REVIEW',detail:'proses'}));
  expect(pending.rows).toMatchObject([{id:'l2',number:null}]);
  const empty=await readAdminMonitoring(monitoringFilters({jenis:'KRE'}));
  expect(empty.rows).toEqual([]);
  expect(empty.trend).toEqual([]);
});

it('requires Super Admin before reading cross-unit data',async()=>{
  source.auth.mockRejectedValueOnce(new Error('Akses ditolak'));
  await expect(readAdminMonitoring(monitoringFilters({}))).rejects.toThrow('Akses ditolak');
});
