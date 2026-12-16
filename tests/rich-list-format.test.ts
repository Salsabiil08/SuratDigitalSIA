import { expect, it } from 'vitest';
import { sanitizeLetterHtml } from '../src/domain/rich-text';
import { richTextDocx } from '../src/lib/rich-docx';

it('preserves a restarted Roman list and a nested square bullet in DOCX', () => {
  const html = '<ol start="4" style="list-style-type:upper-roman"><li>Empat<ul style="list-style-type:square"><li>Rincian</li></ul></li><li>Lima</li></ol>';
  const safe = sanitizeLetterHtml(html);
  expect(safe).toContain('<ol start="4" style="list-style-type:upper-roman">');
  const output = richTextDocx(safe);
  expect(output).toMatch(/IV\. [\s\S]*Empat[\s\S]*▪ [\s\S]*Rincian[\s\S]*V\. [\s\S]*Lima/);
});
