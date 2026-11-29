import JSZip from 'jszip';
import { jakartaDate } from '@/domain/workflow';
import { numberRegister } from '@/server/number-register';

const sheetNs = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const officeNs = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const relsNs = 'http://schemas.openxmlformats.org/package/2006/relationships';
const sheets = [['IN', 'Internal'], ['KRE', 'Eksternal'], ['Tag', 'Pengantar Tagihan']] as const;
const widths = [7, 21, 36, 17, 29, 24, 32, 32, 55, 10, 10, 18];
const batchSize = 500;
const xml = (value: string) => value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const styles = `<styleSheet xmlns="${sheetNs}">
  <numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts>
  <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
  <fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFB30B0B"/><bgColor indexed="64"/></patternFill></fill>
    <fill><patternFill patternType="solid"><fgColor rgb="FFF8F4F3"/><bgColor indexed="64"/></patternFill></fill></fills>
  <borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border>
    ${['left','right','top','bottom'].map(side=>`<${side} style="thin"><color rgb="FFE4DDDB"/></${side}>`).join('')}<diagonal/></border></borders>
  <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
  <cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>
    <xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf>
    ${[0,3].flatMap(fill=>[0,164].map(format=>`<xf numFmtId="${format}" fontId="0" fillId="${fill}" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf>`)).join('')}
  </cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

function worksheetRow(values: (string | number | null)[], row: number) {
  const cells = values.map((value, index) => {
    const address = String.fromCharCode(65 + index) + row;
    const base = row % 2 === 0 ? 2 : 4;
    const date = row > 1 && index === 3 && typeof value === 'string' && /^\d{2}\/\d{2}\/\d{4}$/.test(value) ? value.split('/') : null;
    const style = row === 1 ? 1 : base + Number(!!date);
    if (date) {
      const [day, month, year] = date;
      const serial = (Date.parse(`${year}-${month}-${day}T00:00:00Z`) - Date.UTC(1899, 11, 30)) / 86400000;
      return `<c r="${address}" s="${style}"><v>${serial}</v></c>`;
    }
    return typeof value === 'number'
      ? `<c r="${address}" s="${style}"><v>${value}</v></c>`
      : `<c r="${address}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value??'')}</t></is></c>`;
  }).join('');
  return `<row r="${row}">${cells}</row>`;
}

export async function GET() {
  try {
    const zip = new JSZip();
    const parts = sheets.map((_, index) => `worksheets/sheet${index+1}.xml`);
    const overrides = parts.map(path=>`<Override PartName="/xl/${path}" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('');
    zip.file('[Content_Types].xml', `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${overrides}</Types>`);
    zip.file('_rels/.rels', `<Relationships xmlns="${relsNs}"><Relationship Id="rId1" Type="${officeNs}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
    zip.file('xl/workbook.xml', `<workbook xmlns="${sheetNs}" xmlns:r="${officeNs}"><bookViews><workbookView/></bookViews><sheets>${sheets.map(([,label],index)=>`<sheet name="${label}" sheetId="${index+1}" r:id="rId${index+1}"/>`).join('')}</sheets></workbook>`);
    zip.file('xl/_rels/workbook.xml.rels', `<Relationships xmlns="${relsNs}">${parts.map((path,index)=>`<Relationship Id="rId${index+1}" Type="${officeNs}/worksheet" Target="${path}"/>`).join('')}<Relationship Id="rIdStyles" Type="${officeNs}/styles" Target="styles.xml"/></Relationships>`);
    zip.file('xl/styles.xml', styles);
    for (const [index, [type]] of sheets.entries()) {
      const register = await numberRegister(new URLSearchParams({jenis:type}));
      const rows = [worksheetRow(register.columns,1)];
      for (let offset = 0; ; offset += batchSize) {
        const records = await register.read(offset,batchSize);
        if (offset + records.length >= 1048576) {
          return Response.json({error:'Jumlah baris melebihi kapasitas satu sheet Excel.'},{status:413});
        }
        rows.push(...records.map((row,i)=>worksheetRow(register.cells(row,offset+i),offset+i+2)));
        if (records.length < batchSize) break;
      }
      const cols = widths.map((width,i)=>`<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`).join('');
      zip.file(`xl/${parts[index]}`, `<worksheet xmlns="${sheetNs}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${rows.join('')}</sheetData><autoFilter ref="A1:L${rows.length}"/></worksheet>`);
    }
    return new Response(await zip.generateAsync({type:'arraybuffer',compression:'DEFLATE'}),{headers:{
      'Content-Type':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition':`attachment; filename="Register_Nomor_Surat_${jakartaDate()}.xlsx"`,
      'Cache-Control':'private, no-store',
      'X-Content-Type-Options':'nosniff',
    }});
  } catch {
    return Response.json({error:'Ekspor register belum dapat dibuat.'},{status:400});
  }
}
