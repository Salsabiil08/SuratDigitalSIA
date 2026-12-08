import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { DispositionResultError, placeDispositionResult } from "../src/server/disposition-overlay";

const TEXT = "Keputusan: Disetujui\nCatatan atau arahan: Saya setujui dan ajukan";

async function letter(options: { label?: boolean; box?: boolean; strokedBox?: boolean } = { label: true }) {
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
    const [x, y, w, h] = [72, 480, 451, 50];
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

  it("menolak bila label disposisi tidak ada, tanpa halaman cadangan", async () => {
    await expect(placeDispositionResult(await letter({ label: false }), TEXT)).rejects.toBeInstanceOf(DispositionResultError);
  });

  it("menolak bila isi tidak muat di kotak yang ada", async () => {
    const long = Array(30).fill("Catatan panjang untuk menguji batas kotak.").join("\n");
    await expect(placeDispositionResult(await letter({ label: true, box: true }), long)).rejects.toBeInstanceOf(DispositionResultError);
  });
});
