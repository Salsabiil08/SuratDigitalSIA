import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { generateLetterDocx } from './fixtures/docx-generator';
import { hasOrganizationSuffix, personOptionLabel } from '@/domain/person-identity';

describe('identitas surat R.05', () => {
  it('memisahkan nama dari jabatan dan unit', () => {
    expect(personOptionLabel({name:'Ahmad Fauzi',title:'General Manager',position:'GM',unitName:'Accounting'}))
      .toBe('Ahmad Fauzi (General Manager)');
    expect(personOptionLabel({name:'Ahmad Fauzi',title:'GM Accounting',position:'GM',unitName:'Accounting'}))
      .toBe('Ahmad Fauzi (General Manager)');
  });

  it('menampilkan Senior Manager dengan unit dengan nama bertanda hubung yang utuh', () => {
    expect(personOptionLabel({name:'Siti Rahma',title:'Senior Manager',position:'SM',unitName:'Finance'}))
      .toBe('Siti Rahma (Senior Manager Finance)');
    expect(personOptionLabel({name:'Anne-Marie',title:'Senior Manager Finance'}))
      .toBe('Anne-Marie (Senior Manager Finance)');
  });

  it('tetap menampilkan identitas ketika jabatan belum tercatat', () => {
    expect(personOptionLabel({name:'Penerima Uji',unitName:'Accounting'})).toBe('Penerima Uji (Accounting)');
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
    expect(xml).toContain(': Ahmad Fauzi (GM Accounting)');
    expect(xml).toContain('Nama Pengirim');
    expect(xml).toContain(': Nama Pengirim (Jabatan Khusus Pengirim)');
    expect(xml).toContain('<w:t>Nama Pengirim</w:t>');
    expect(xml).not.toContain('{{SIGNATURE_');
  });
});

it('merapikan metadata salinan draft lama tanpa menyentuh perihal, isi, atau nama bertanda hubung', async () => {
  const { correctDraftIdentityLabels } = await import('@/lib/legacy-internal-output');
  const bytes = await generateLetterDocx({
    r05:{kind:'INTERNAL',senderName:'Salsabiila',senderTitle:'General Manager'},
    recipientName:'Anne-Marie',recipientPosition:'Senior Manager',
    subject:'Permintaan — Finance',contentText:'Isi — Finance',signatureCount:0,
  });
  const legacy = await JSZip.loadAsync(bytes);
  const part = legacy.file('word/document.xml')!;
  const xml = (await part.async('string')).replace('Anne-Marie (Senior Manager)', 'Anne-Marie — Senior Manager Finance')
    .replace('Salsabiila (General Manager)', 'Salsabiila — General Manager');
  legacy.file('word/document.xml', xml);
  const preview = await correctDraftIdentityLabels(await legacy.generateAsync({type:'uint8array'}));
  const output = await (await JSZip.loadAsync(preview)).file('word/document.xml')!.async('string');
  expect(output).toBe(xml.replace('Anne-Marie — Senior Manager Finance', 'Anne-Marie (Senior Manager)')
    .replace('Salsabiila — General Manager', 'Salsabiila (General Manager)'));
});
