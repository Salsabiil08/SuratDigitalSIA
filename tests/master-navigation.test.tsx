import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  currentUser: vi.fn(),
  adminClient: vi.fn(),
}));
vi.mock('@/server/auth', () => ({getCurrentUser:mocks.currentUser, requireSuperAdmin:vi.fn()}));
vi.mock('@/lib/supabase/admin', () => ({createAdminClient:mocks.adminClient}));
vi.mock('next/navigation', () => ({redirect:(path:string)=>{throw new Error(path);}}));
vi.mock('../src/app/(dashboard)/admin/persuratan/letterhead-section', () => ({
  LetterheadSection:()=> <p>Panel kop</p>,
}));
vi.mock('../src/app/(dashboard)/admin/persuratan/numbering-section', () => ({
  NumberingSection:({tab}:{tab:string})=> <p>Panel {tab}</p>,
}));
vi.mock('../src/app/(dashboard)/admin/persuratan/signing-section', () => ({
  AdminSigningSection:({tab}:{tab:string})=> <p>Panel {tab}</p>,
}));
import MasterPersuratanPage from '../src/app/(dashboard)/admin/persuratan/page';
import MasterBankPage from '../src/app/(dashboard)/admin/bank/page';

it.each(['kop','jenis','seri','ttd','stempel'])('opens the requested Master Persuratan tab %s', async tab => {
  mocks.currentUser.mockResolvedValue({isActive:true,isSuperAdmin:true});
  const html = renderToStaticMarkup(await MasterPersuratanPage({searchParams:Promise.resolve({tab})}));
  expect(html).toContain('Master Persuratan');
  expect(html).toContain('Panel '+tab);
  expect(html).toMatch(new RegExp('(?=[^>]*aria-current="page")(?=[^>]*href="/admin/persuratan\\?tab='+tab+'")[^>]+>'));
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
});

it('rejects non-admin Master requests before reading administrative data', async () => {
  mocks.currentUser.mockResolvedValue({isActive:true,isSuperAdmin:false});
  const params = {searchParams:Promise.resolve({tab:'ttd'})};
  expect(renderToStaticMarkup(await MasterPersuratanPage(params))).not.toContain('Panel ttd');
  expect(renderToStaticMarkup(await MasterBankPage())).not.toContain('Master Bank');
  expect(mocks.adminClient).not.toHaveBeenCalled();
  mocks.currentUser.mockResolvedValue(null);
  await expect(MasterPersuratanPage(params)).rejects.toThrow('/login');
  await expect(MasterBankPage()).rejects.toThrow('/login');
});
