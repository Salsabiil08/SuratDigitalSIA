import JSZip from 'jszip';
import { expect, it } from 'vitest';
import { sanitizeLetterhead, validateDispositionLetterhead } from '../src/server/letterhead';

it('removes machine-specific attached Word templates but preserves local embedded images', async () => {
  const zip = new JSZip();
  zip.file('word/document.xml', '<w:document><w:body><w:sectPr><w:headerReference r:id="header1"/></w:sectPr></w:body></w:document>');
  zip.file('word/header1.xml', '<w:hdr/>');
  zip.file('word/settings.xml', '<w:settings><w:attachedTemplate r:id="rId1"/></w:settings>');
  zip.file('word/_rels/settings.xml.rels', '<Relationships><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/attachedTemplate" Target="file:///D:/SIG/Template.dotx" TargetMode="External"/></Relationships>');
  zip.file('word/_rels/document.xml.rels', '<Relationships><Relationship Id="logo" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/logo.png"/></Relationships>');
  zip.file('word/media/logo.png', Buffer.from('embedded-logo'));

  const original = new Uint8Array(await zip.generateAsync({ type: 'uint8array' }));
  const sanitized = await sanitizeLetterhead(original);
  const result = await JSZip.loadAsync(sanitized);

  expect(await result.file('word/settings.xml')!.async('string')).not.toContain('attachedTemplate');
  expect(await result.file('word/_rels/settings.xml.rels')!.async('string')).not.toContain('TargetMode="External"');
  expect(await result.file('word/_rels/document.xml.rels')!.async('string')).toContain('media/logo.png');
  expect(await result.file('word/media/logo.png')!.async('string')).toBe('embedded-logo');
  await expect(validateDispositionLetterhead(sanitized)).resolves.toBeUndefined();
});
