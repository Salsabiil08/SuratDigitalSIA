import JSZip from 'jszip';
import { expect, it, vi } from 'vitest';

const registerMock = vi.hoisted(() => vi.fn());
vi.mock('@/server/number-register', () => ({ numberRegister: registerMock }));
import { GET } from '../src/app/api/register-nomor/route';

it('writes all three XLSX sheets, including empty sheets, with independent numbering and formatting', async () => {
  const read = vi.fn(async (offset: number) => Array.from({length:offset === 0 ? 500 : 1}, (_, i) => offset+i));
  registerMock.mockImplementation(async (params: URLSearchParams) => ({
    columns:['No.','Urutan Penerbitan','Nomor surat','Tanggal surat','Jenis surat','Unit','Pengirim','Penerima','Perihal','Bulan','Tahun','Status nomor'],
    read: params.get('jenis') === 'IN' ? read : async () => [],
    cells: (sequence: number, index: number) => [index+1,sequence+4,'00425-Tag/FIN/SIA/11.2026','25/11/2026','Internal','FIN','From Resmi','Penerima','A & B',11,2026,'Batal'],
  }));
  const response = await GET();
  expect(response.status).toBe(200);
  expect(response.headers.get('content-disposition')).toMatch(/Register_Nomor_Surat_\d{4}-\d{2}-\d{2}\.xlsx/);
  const zip = await JSZip.loadAsync(await response.arrayBuffer());
  const part = (path:string) => zip.file('xl/'+path)!.async('string');
  const workbook = await part('workbook.xml');
  expect([...workbook.matchAll(/<sheet name="([^"]+)"/g)].map(match=>match[1])).toEqual(['Internal','Eksternal','Pengantar Tagihan']);
  const internal = await part('worksheets/sheet1.xml');
  expect(read.mock.calls).toEqual([[0,500],[500,500]]);
  expect(internal).toContain('<c r="A502" s="2"><v>501</v></c>');
  expect(internal).toContain('<c r="C2" s="2" t="inlineStr">');
  expect(internal).toContain('<c r="D2" s="3"><v>');
  expect(internal).toContain('A &amp; B');
  expect(internal).toContain('From Resmi');
  expect(internal).toContain('state="frozen"');
  expect(internal).toContain('autoFilter ref="A1:L502"');
  expect(await part('worksheets/sheet2.xml')).toContain('autoFilter ref="A1:L1"');
  expect(await part('worksheets/sheet3.xml')).toContain('autoFilter ref="A1:L1"');
  expect(await part('styles.xml')).toContain('formatCode="dd/mm/yyyy"');
});
