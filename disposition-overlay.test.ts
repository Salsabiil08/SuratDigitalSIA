import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { DispositionResultError, placeDispositionResult } from "../src/server/disposition-overlay";

const TEXT = "Keputusan: Disetujui\nCatatan atau arahan: Saya setujui dan ajukan";

async function letter(options: { label?: boolean; box?: boolean } = { label: true }) {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  page.drawText("Hormat kami,", { x: 450, y: 600, size: 11, font });
  if (options.label) page.drawText("Disposisi Direktur Utama", { x: 72, y: 540, size: 11, font });
  if (options.box) {
    // Garis kotak berupa persegi panjang tipis terisi, seperti hasil cetak Chromium.
    const [x, y, w, h] = [72, 480, 451, 50];
    for (const r of [[x, y + h, w, 0.5], [x, y, w, 0.5], [x, y, 0.5, h], [x + w, y, 0.5, h]])
      page.drawRectangle({ x: r[0], y: r[1], width: r[2], height: r[3], color: rgb(0, 0, 0) });
  }
  return pdf.save();
}

describe("hasil disposisi di dalam kotak surat", () => {
  it("menggambar kotak dan menulis hasil di halaman yang sama bila PDF belum punya kotak", async () => {
    const out = await placeDispositionResult(await letter({ label: true }), TEXT);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });

  it("mengisi kotak yang sudah ada tanpa menambah halaman", async () => {
    const out = await placeDispositionResult(await letter({ label: true, box: true }), TEXT);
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
