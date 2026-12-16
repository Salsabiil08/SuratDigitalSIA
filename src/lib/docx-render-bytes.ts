import type JSZip from 'jszip';

/** docx-preview reads paragraph-style indentation attributes even for w:tblInd. */
export async function docxRenderBytes(zip: JSZip, xml: string, original: ArrayBuffer | Uint8Array) {
  const adapted = xml.replace(
    /<!-- SIADocs body table indent --><w:tblInd w:type="dxa" w:w="(\d+)"\/>/g,
    (_, width: string) => `<w:tblInd w:type="dxa" w:w="${width}" w:left="${width}"/>`,
  );
  if (adapted === xml) return original;
  zip.file('word/document.xml', adapted);
  return zip.generateAsync({ type: 'uint8array' });
}
