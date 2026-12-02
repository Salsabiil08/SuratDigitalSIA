import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { generateLetterDocx } from '@/lib/docx-generator';
import { hasOrganizationSuffix, personOptionLabel } from '@/domain/person-identity';

describe('identitas surat R.05', () => {
  it('memisahkan nama dari jabatan dan unit', () => {
    expect(personOptionLabel({name:'Ahmad Fauzi',title:'General Manager',position:'GM',unitName:'Accounting'}))
      .toBe('Ahmad Fauzi — GM Accounting');
    expect(personOptionLabel({name:'Ahmad Fauzi',title:'GM Accounting',position:'GM',unitName:'Accounting'}))
      .toBe('Ahmad Fauzi — GM Accounting');
  });

  it('tetap menampilkan identitas ketika jabatan belum tercatat', () => {
    expect(personOptionLabel({name:'Penerima Uji',unitName:'Accounting'})).toBe('Penerima Uji — Accounting');
  });

  it('menolak label organisasi pada kolom nama, tetapi mempertahankan nama pribadi', () => {
    const positions = [{name:'General Manager',code:'GM'}];
    const units = [{name:'Accounting'}];
    expect(hasOrganizationSuffix('Ahmad Fauzi (GM Accounting)',positions,units)).toBe(true);
    expect(hasOrganizationSuffix('Ahmad Fauzi — Accounting',positions,units)).toBe(true);
    expect(hasOrganizationSuffix('Ahmad Fauzi (Ahmad)',positions,units)).toBe(false);
  });

  it('merender identitas di metadata korespondensi dan nama pengirim saja di bagian penutup', async () => {
    const bytes = await generateLetterDocx({
      r05:{kind:'INTERNAL',senderName:'Nama Pengirim',senderTitle:'Jabatan Khusus Pengirim'},
      recipientName:'Ahmad Fauzi',recipientPosition:'GM Accounting',
      signatureCount:0,contentText:'Isi surat',
    });
    const xml = await (await JSZip.loadAsync(bytes)).file('word/document.xml')!.async('string');
    expect(xml).toContain(': Ahmad Fauzi — GM Accounting');
    expect(xml).toContain('Nama Pengirim');
    expect(xml).toContain(': Nama Pengirim — Jabatan Khusus Pengirim');
    expect(xml).toContain('<w:t>Nama Pengirim</w:t>');
    expect(xml).not.toContain('{{SIGNATURE_');
  });
});
