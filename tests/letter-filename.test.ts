import {expect,it} from 'vitest';
import {letterFilename,letterContentDisposition,convertedLetterFilename} from '@/domain/letter-filename';

it('preserves capitalization, spaces and Unicode across formats',()=>{
  const title='Permintaan Pembayaran Édisi Khusus';
  const header=letterContentDisposition(title,'DOCX');
  expect(header).toContain('attachment');
  expect(convertedLetterFilename(header,'PDF')).toBe(title+'.pdf');
});

it('removes unsafe characters and distinguishes disposition results',()=>{
  expect(letterFilename('Permintaan/Pembayaran','DOCX',true)).toBe('Permintaan Pembayaran Hasil Disposisi.docx');
  expect(letterContentDisposition('Laporan\r\nUji','PDF')).not.toMatch(/[\r\n]/);
});
