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

  it('merender nama penerima tebal dan jabatan pada baris berbeda serta nama pengirim saja', async () => {
    const bytes = await generateLetterDocx({
      r05:{kind:'INTERNAL',senderName:'Nama Pengirim',senderTitle:'Jabatan Khusus Pengirim'},
      recipientName:'Ahmad Fauzi',recipientPosition:'GM Accounting',
      signatureCount:0,contentText:'Isi surat',
    });
    const xml = await (await JSZip.loadAsync(bytes)).file('word/document.xml')!.async('string');
    expect(xml).toMatch(/<w:b\/>[^]*?<w:t>Ahmad Fauzi<\/w:t><\/w:r>\s*<\/w:p>\s*<w:p>[^]*?<w:t>GM Accounting<\/w:t><\/w:r>\s*<\/w:p>\s*<w:p>[^]*?<w:t>di Tempat/);
    expect(xml).toContain('Nama Pengirim');
    expect(xml).not.toContain('Jabatan Khusus Pengirim');
    expect(xml).not.toContain('{{SIGNATURE_');
  });
});
