import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import type { PDFPageProxy } from "pdfjs-dist";

/** Galat yang pesannya aman ditampilkan ke pengguna (HTTP 422). */
export class DispositionResultError extends Error {}

export const DISPOSITION_RESULT_VERSION="SIADocs: keputusan disposisi awal v2";

export function dispositionDecisionText(decision:"APPROVED"|"REJECTED"|"FOLLOW_UP",note?:string|null,officer?:string,assignee?:string) {
  const labels={APPROVED:["Disetujui","Catatan"],REJECTED:["Ditolak","Alasan penolakan"],FOLLOW_UP:["Perlu Tindak Lanjut","Instruksi tindak lanjut"]};
  const [result,detail]=labels[decision];
  return [
    `Keputusan: ${result}`,
    note?.trim() ? `${detail}: ${note.trim()}` : "",
    decision==="FOLLOW_UP"&&assignee ? `Penanggung jawab: ${assignee}` : "",
    officer ? `Pejabat pemberi keputusan: ${officer}` : "",
  ].filter(Boolean).join("\n");
}

type Box = { x: number; y: number; width: number; height: number }; // koordinat PDF (asal kiri-bawah)
type Found = { pageIndex: number; labelX: number; labelBaseline: number; box: Box; font: StandardFonts; labelSize:number };

const PADDING = 6;
const MIN_READABLE_SIZE = 6;
const MAX_BOX_GAP = 60; // jarak maksimum label ke garis atas kotak (pt)
const MIN_DETECTED_BOX_HEIGHT = 40;
const MAX_DETECTED_BOX_HEIGHT = 140;

type Matrix = [number, number, number, number, number, number];
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];
const isMatrix = (value: unknown): value is Matrix => Array.isArray(value) && value.length === 6 && value.every((n) => typeof n === "number");
const isBounds = (value: unknown): value is [number, number, number, number] =>
  value != null && typeof value === "object" && "length" in value && value.length === 4;

/** Mengumpulkan batas semua path vektor di halaman, termasuk border tabel yang di-stroke Chromium. */
async function pathBounds(page: PDFPageProxy, ops: Record<string, number>) {
  const list = await page.getOperatorList();
  const shapes: Box[] = [];
  const stack: Matrix[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  list.fnArray.forEach((fn, i) => {
    const args: unknown = list.argsArray[i];
    if (fn === ops.save) stack.push(ctm);
    else if (fn === ops.restore) ctm = stack.pop() ?? ctm;
    else if (fn === ops.transform && isMatrix(args)) ctm = multiply(args, ctm);
    else if (fn === ops.constructPath && Array.isArray(args) && isBounds(args[2])) {
      const [x0, y0, x1, y1] = Array.from(args[2] as ArrayLike<number>);
      const point = (x: number | undefined, y: number | undefined) => [
        ctm[0] * (x ?? 0) + ctm[2] * (y ?? 0) + ctm[4], ctm[1] * (x ?? 0) + ctm[3] * (y ?? 0) + ctm[5],
      ] as const;
      const corners = [point(x0, y0), point(x0, y1), point(x1, y0), point(x1, y1)];
      const xs = corners.map(([x]) => x), ys = corners.map(([, y]) => y);
      shapes.push({
        x: Math.min(...xs), y: Math.min(...ys),
        width: Math.max(...xs) - Math.min(...xs),
        height: Math.max(...ys) - Math.min(...ys),
      });
    }
  });
  return shapes;
}

/** Mencari label "Disposisi <Jabatan>" terakhir dan kotak yang memang sudah ada di bawahnya. */
async function findDisposition(bytes: Uint8Array): Promise<Found | null> {
  // Dimuat saat runtime dari node_modules (bukan di-bundle webpack); berkasnya disertakan lewat outputFileTracingIncludes.
  const pdfjs = await import(/* webpackIgnore: true */ "pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
  try {
    const doc = await task.promise;
    for (let n = doc.numPages; n >= 1; n--) {
      const page = await doc.getPage(n);
      const content = await page.getTextContent();
      const hits = content.items.filter((item) => "str" in item && /^Disposisi(\s|$)/.test(item.str.trim()));
      const hit = hits[hits.length - 1];
      if (!hit || !("transform" in hit)) continue;
      const labelX = hit.transform[4];
      const labelBaseline = hit.transform[5];

      const family="fontName" in hit ? content.styles[hit.fontName]?.fontFamily?.toLowerCase()||"" : "";
      const font=family.includes("mono") ? StandardFonts.Courier
        : family.includes("serif")&&!family.includes("sans") ? StandardFonts.TimesRoman : StandardFonts.Helvetica;
      const shapes = await pathBounds(page, pdfjs.OPS as unknown as Record<string, number>);
      // DOCX hasil render Chromium biasanya menyimpan border tabel sebagai satu path
      // persegi panjang yang di-stroke, bukan empat persegi panjang tipis yang di-fill.
      // Deteksi bentuk utuh terlebih dahulu; posisi label + ukuran membatasi false positive.
      const wholeBox = shapes
        .filter((shape) => {
          const top = shape.y + shape.height;
          const gap = labelBaseline - top;
          return shape.width >= 120
            && shape.height >= MIN_DETECTED_BOX_HEIGHT
            && shape.height <= MAX_DETECTED_BOX_HEIGHT
            && gap > 0 && gap <= MAX_BOX_GAP
            && Math.abs(shape.x - labelX) < 12;
        })
        .sort((a, b) => (labelBaseline - (a.y + a.height)) - (labelBaseline - (b.y + b.height)))[0];
      if (wholeBox) {
        return { pageIndex: n - 1, labelX, labelBaseline, box: wholeBox, font, labelSize:hit.height };
      }

      // Kompatibilitas dengan PDF lama yang menggambar setiap sisi sebagai garis terpisah.
      const below = shapes
        .filter((line) => line.height <= 2 && line.width > 100
          && line.y < labelBaseline
          && labelBaseline - line.y > 0
          && Math.abs(line.x - labelX) < 12)
        .sort((a, b) => b.y - a.y);
      for(const top of below.filter(line=>labelBaseline-line.y<=MAX_BOX_GAP&&line.width>=120)){
        const bottom=below.find(line=>{
          const height=top.y-line.y;
          return height>=MIN_DETECTED_BOX_HEIGHT&&height<=MAX_DETECTED_BOX_HEIGHT
            &&Math.abs(line.x-top.x)<4&&Math.abs(line.width-top.width)<4;
        });
        if(!bottom)continue;
        const edge=(x:number)=>shapes.some(shape=>shape.width<=2&&Math.abs(shape.x-x)<4
          && Math.abs(shape.y-bottom.y)<4&&Math.abs(shape.y+shape.height-top.y)<4);
        if(!edge(top.x)||!edge(top.x+top.width))continue;
        const box={x:top.x,y:bottom.y,width:top.width,height:top.y-bottom.y};
        return {pageIndex:n-1,labelX,labelBaseline,box,font,labelSize:hit.height};
      }
    }
    return null;
  } finally {
    await task.destroy();
  }
}

function wrap(text: string, font: PDFFont, size: number, width: number, maxLines:number) {
  const lines: string[] = [];
  const measure = (value:string)=>font.widthOfTextAtSize(value,size);
  for (const paragraph of text.split(/\r\n?|\n/)) {
    let line="";
    for (const token of paragraph.match(/\S+|[ \u00a0]+/gu)||[]) {
      if(measure(line+token)<=width){line+=token;continue;}
      if(line){lines.push(line.trimEnd());line="";}
      if(lines.length>=maxLines)return null;
      if(!token.trim())continue;
      if(measure(token)<=width){line=token;continue;}
      // Break a long reference or URL without inserting or dropping characters.
      for(const character of token){
        if(measure(line+character)>width){
          if(!line)return null;
          lines.push(line);
          if(lines.length>=maxLines)return null;
          line="";
        }
        line+=character;
      }
    }
    lines.push(line);
    if(lines.length>maxLines)return null;
  }
  return lines;
}

/**
 * Menulis hasil disposisi di dalam kotak disposisi pada halaman surat asal. Tidak pernah menambah halaman.
 * - Kotak sudah ada di PDF (template baru): teks diisi di dalamnya.
 * - Kotak belum ada: hentikan proses agar format PDF asli tetap utuh.
 * Bila label tidak ada atau isi tidak muat, melempar DispositionResultError. Berkas asal tidak diubah.
 */
export async function placeDispositionResult(original: Uint8Array, text: string): Promise<Uint8Array> {
  const found = await findDisposition(original).catch(() => null);
  if (!found) throw new DispositionResultError("Kotak disposisi pada surat asal tidak terdeteksi. PDF asli tidak diubah.");

  const pdf = await PDFDocument.load(original, { updateMetadata: false });
  const page = pdf.getPage(found.pageIndex);
  const font = await pdf.embedFont(found.font);
  const box = found.box;
  const width=box.width-2*PADDING;
  const height=box.height-2*PADDING;
  const supported=new Set(font.getCharacterSet());
  if([...text].some(character=>!['\r','\n','\t'].includes(character)&&!supported.has(character.codePointAt(0)!))){
    throw new DispositionResultError("Ada karakter dalam hasil disposisi yang tidak didukung font pada kotak surat.");
  }
  const layout=(size:number)=>{
    const fullHeight=font.heightAtSize(size);
    const ascent=font.heightAtSize(size,{descender:false});
    if(fullHeight>height)return null;
    const tightAdvance=Math.max(fullHeight,size*1.08);
    const maxLines=1+Math.floor((height-fullHeight)/tightAdvance);
    const lines=wrap(text.replace(/\t/g,'    '),font,size,width,maxLines);
    if(!lines)return null;
    const advance=lines.length>1?Math.min(size*1.24,(height-fullHeight)/(lines.length-1)):0;
    return {size,lines,ascent,advance};
  };
  let low=MIN_READABLE_SIZE;
  let high=Math.max(low,found.labelSize||11);
  let best=layout(low);
  if(!best)throw new DispositionResultError("Hasil disposisi tidak muat dalam kotak surat pada ukuran huruf yang masih terbaca. Catatan tersimpan tetap tersedia di detail disposisi.");
  const preferred=layout(high);
  if(preferred)best=preferred;
  else for(let step=0;step<12&&high-low>0.04;step++){
    const middle=(low+high)/2;
    const candidate=layout(middle);
    if(candidate){best=candidate;low=middle;}else high=middle;
  }
  const y=box.y+box.height-PADDING-best.ascent;
  for(const [index,line] of best.lines.entries()){
    if(line)page.drawText(line,{x:box.x+PADDING,y:y-index*best.advance,size:best.size,font,color:rgb(0,0,0)});
  }
  pdf.setSubject(DISPOSITION_RESULT_VERSION);
  return pdf.save();
}
