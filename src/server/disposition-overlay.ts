import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import type { PDFPageProxy } from "pdfjs-dist";

/** Galat yang pesannya aman ditampilkan ke pengguna (HTTP 422). */
export class DispositionResultError extends Error {}

type Box = { x: number; y: number; width: number; height: number }; // koordinat PDF (asal kiri-bawah)
type Found = { pageIndex: number; labelX: number; labelBaseline: number; box: Box | null };

const BOTTOM_MARGIN = 48;
const PADDING = 6;
const MIN_BOX_HEIGHT = 45; // setara 900 twips pada kotak disposisi di template
const FONT_SIZES = [10.5, 10, 9.5, 9, 8.5, 8];
const MAX_BOX_GAP = 60; // jarak maksimum label ke garis atas kotak (pt)

type Matrix = [number, number, number, number, number, number];
const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5],
];
const isMatrix = (value: unknown): value is Matrix => Array.isArray(value) && value.length === 6 && value.every((n) => typeof n === "number");
const isBounds = (value: unknown): value is [number, number, number, number] =>
  value != null && typeof value === "object" && "length" in value && value.length === 4;

/** Mengumpulkan garis mendatar (persegi panjang tipis terisi) di halaman, dalam koordinat PDF. */
async function horizontalLines(page: PDFPageProxy, ops: Record<string, number>) {
  const list = await page.getOperatorList();
  const lines: Box[] = [];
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
      const [ax, ay] = point(x0, y0);
      const [bx, by] = point(x1, y1);
      const box = { x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) };
      if (box.height <= 2 && box.width > 100) lines.push(box);
    }
  });
  return lines;
}

/** Mencari label "Disposisi <Jabatan>" terakhir pada surat asal dan kotak di bawahnya (bila ada). */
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

      // Kotak = dua garis mendatar terdekat di bawah label, selebar kotak.
      const below = (await horizontalLines(page, pdfjs.OPS as unknown as Record<string, number>))
        .filter((l) => l.y < labelBaseline && labelBaseline - l.y <= MAX_BOX_GAP + 400 && Math.abs(l.x - labelX) < 12)
        .sort((a, b) => b.y - a.y);
      const top = below.find((l) => labelBaseline - l.y <= MAX_BOX_GAP);
      const bottom = top && below.find((l) => l.y < top.y - 20 && Math.abs(l.width - top.width) < 4);
      const box = top && bottom
        ? { x: top.x, y: bottom.y, width: top.width, height: top.y + top.height - bottom.y }
        : null;
      return { pageIndex: n - 1, labelX, labelBaseline, box };
    }
    return null;
  } finally {
    await task.destroy();
  }
}

// Helvetica bawaan PDF hanya mengenal WinAnsi; karakter lain diganti agar tidak melempar galat.
const safe = (text: string) => text.replace(/[^\x20-\x7E -ÿ–—‘’“”•]/g, "?");

function wrap(text: string, font: PDFFont, size: number, width: number) {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of safe(paragraph).split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(next, size) > width) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
  }
  return lines;
}

/**
 * Menulis hasil disposisi di dalam kotak disposisi pada halaman surat asal. Tidak pernah menambah halaman.
 * - Kotak sudah ada di PDF (template baru): teks diisi di dalamnya.
 * - Kotak belum ada (PDF lama): kotak digambar tepat di bawah label.
 * Bila label tidak ada atau isi tidak muat, melempar DispositionResultError. Berkas asal tidak diubah.
 */
export async function placeDispositionResult(original: Uint8Array, text: string): Promise<Uint8Array> {
  const found = await findDisposition(original).catch(() => null);
  if (!found) throw new DispositionResultError("Surat asal tidak memiliki kotak disposisi, sehingga hasil tidak dapat dituliskan.");

  const pdf = await PDFDocument.load(original, { updateMetadata: false });
  const page = pdf.getPage(found.pageIndex);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const existing = found.box;
  const left = existing ? existing.x : found.labelX;
  const boxWidth = existing ? existing.width : page.getWidth() - 2 * found.labelX;
  const top = existing ? existing.y + existing.height : found.labelBaseline - 8;
  const floor = existing ? existing.y : BOTTOM_MARGIN;

  for (const size of FONT_SIZES) {
    const lineHeight = size * 1.35;
    const lines = wrap(text, font, size, boxWidth - 2 * PADDING);
    const needed = lines.length * lineHeight + 2 * PADDING;
    if (existing ? needed > existing.height : top - Math.max(MIN_BOX_HEIGHT, needed) < floor) continue;
    if (!existing) {
      const height = Math.max(MIN_BOX_HEIGHT, needed);
      page.drawRectangle({ x: left, y: top - height, width: boxWidth, height, borderColor: rgb(0, 0, 0), borderWidth: 0.75 });
    }
    lines.forEach((line, i) =>
      page.drawText(line, { x: left + PADDING, y: top - PADDING - size - i * lineHeight + 2, size, font, color: rgb(0, 0, 0) }),
    );
    return pdf.save();
  }
  throw new DispositionResultError("Isi hasil disposisi terlalu panjang untuk kotak disposisi di surat. Persingkat catatan, lalu coba lagi.");
}
