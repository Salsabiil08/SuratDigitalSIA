import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { DispositionResultError, dispositionDecisionText, DISPOSITION_RESULT_VERSION, placeDispositionResult } from "../src/server/disposition-overlay";

const TEXT = "Keputusan: Disetujui\nCatatan atau arahan: Saya setujui dan ajukan";

async function letter(options: { label?: boolean; box?: boolean; strokedBox?: boolean; deepBox?:boolean } = { label: true }) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText("Hormat kami,", { x: 450, y: 600, size: 11, font });
  if (options.label) page.drawText("Disposisi Direktur Utama", { x: 72, y: 540, size: 11, font });
  if (options.strokedBox) {
    // Border tabel DOCX yang dirender Chromium dapat menjadi satu path rectangle + stroke.
    page.drawRectangle({ x: 72, y: 480, width: 451, height: 50, borderColor: rgb(0, 0, 0), borderWidth: 0.5 });
  } else if (options.box) {
    // Format lama: empat sisi sebagai persegi panjang tipis terisi.
    const [x, y, w, h] = options.deepBox ? [72,440,451,90] : [72,480,451,50];
    for (const r of [[x, y + h, w, 0.5], [x, y, w, 0.5], [x, y, 0.5, h], [x + w, y, 0.5, h]])
      page.drawRectangle({ x: r[0], y: r[1], width: r[2], height: r[3], color: rgb(0, 0, 0) });
  }
  return pdf.save();
}

describe("hasil disposisi di dalam kotak surat", () => {
  it("menolak PDF yang hanya memiliki label tanpa kotak template", async () => {
    await expect(placeDispositionResult(await letter({ label: true }), TEXT)).rejects.toBeInstanceOf(DispositionResultError);
  });

  it("mengisi kotak yang sudah ada tanpa menambah halaman", async () => {
    const out = await placeDispositionResult(await letter({ label: true, box: true }), TEXT);
    const parsed = await PDFDocument.load(out);
    expect(parsed.getPageCount()).toBe(1);
    expect(parsed.getSubject()).toBe(DISPOSITION_RESULT_VERSION);
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({ data: new Uint8Array(out), verbosity: 0 });
    try {
      const content = await (await task.promise).getPage(1).then((page) => page.getTextContent());
      const rendered = content.items.filter((item) => "str" in item).map((item) => item.str).join(" ");
      expect(rendered).toContain("Keputusan: Disetujui");
      expect(rendered).toContain("Catatan atau arahan: Saya setujui dan ajukan");
    } finally { await task.destroy(); }
  });

  it("mengisi border tabel DOCX yang dirender sebagai satu stroked rectangle", async () => {
    const out = await placeDispositionResult(await letter({ label: true, strokedBox: true }), TEXT);
    const parsed = await PDFDocument.load(out);
    expect(parsed.getPageCount()).toBe(1);
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({ data: new Uint8Array(out), verbosity: 0 });
    try {
      const content = await (await task.promise).getPage(1).then((page) => page.getTextContent());
      const rendered = content.items.filter((item) => "str" in item).map((item) => item.str).join(" ");
      expect(rendered).toContain("Keputusan: Disetujui");
      expect(rendered).toContain("Catatan atau arahan: Saya setujui dan ajukan");
    } finally { await task.destroy(); }
  });

  it("menemukan sisi bawah kotak semula meski jauh dari label",async()=>{
    const out=await placeDispositionResult(await letter({label:true,box:true,deepBox:true}),TEXT);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });

  it("menolak bila label disposisi tidak ada, tanpa halaman cadangan", async () => {
    await expect(placeDispositionResult(await letter({ label: false }), TEXT)).rejects.toBeInstanceOf(DispositionResultError);
  });

  it("menolak bila isi tidak muat di kotak yang ada", async () => {
    const long = Array(30).fill("Catatan panjang untuk menguji batas kotak.").join("\n");
    await expect(placeDispositionResult(await letter({ label: true, box: true }), long)).rejects.toBeInstanceOf(DispositionResultError);
  });
});

it.each([
 ["APPROVED","Disetujui","Catatan",false],
 ["REJECTED","Ditolak","Alasan penolakan",false],
 ["FOLLOW_UP","Perlu Tindak Lanjut","Instruksi tindak lanjut",true],
] as const)("memakai keputusan awal %s di dalam kotak master",async(decision,result,label,hasAssignee)=>{
 const text=dispositionDecisionText(decision,"Rincian uji","Pejabat Uji","GM Uji");
 expect(text).toContain("Keputusan: "+result);
 expect(text).toContain(label+": Rincian uji");
 expect(text).toContain("Pejabat pemberi keputusan: Pejabat Uji");
 expect(text.includes("Penanggung jawab: GM Uji")).toBe(hasAssignee);
 const original=await letter({label:true,strokedBox:true});
 const snapshot=Buffer.from(original);
 await expect(placeDispositionResult(original,text)).resolves.toBeInstanceOf(Uint8Array);
 expect(Buffer.from(original)).toEqual(snapshot);
});

it("shrinks below 8 pt and preserves a long unbroken reference inside the existing box",async()=>{
 const original=await letter({label:true,strokedBox:true});
 const ref="X".repeat(115);
 const text=["Keputusan: Perlu Tindak Lanjut","Instruksi: Silakan proses dokumen lengkap.",ref,"Penanggung jawab: GM. Pejabat: Direktur Utama"].join("\n");
 const bytes=await placeDispositionResult(original,text);
 const pdfjs=await import("pdfjs-dist/legacy/build/pdf.mjs");
 const task=pdfjs.getDocument({data:new Uint8Array(bytes),verbosity:0});
 try{
  const document=await task.promise;
  expect(document.numPages).toBe(1);
  const content=await (await document.getPage(1)).getTextContent();
  const items=content.items.filter(item=>"str" in item).filter(item=>item.transform[5]<530&&item.str.trim());
  expect(items.some(item=>item.height<8)).toBe(true);
  const referenceParts=items.filter(item=>/^X+$/.test(item.str.trim())).map(item=>item.str.trim());
  expect(referenceParts.length).toBeGreaterThan(1);
  expect(referenceParts.join("")).toBe(ref);
  expect(items.every(item=>item.transform[4]>=72&&item.transform[4]+item.width<=523&&item.transform[5]>=480)).toBe(true);
 }finally{await task.destroy();}
});

it("reports an unreadable layout without asking to shorten stored notes",async()=>{
 const original=await letter({label:true,strokedBox:true});
 await expect(placeDispositionResult(original,"Catatan panjang. ".repeat(250))).rejects.toThrow(/masih terbaca.*tersimpan/);
});
