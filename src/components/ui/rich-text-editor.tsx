"use client";

import * as React from "react";
import { sanitizeLetterHtml, plainTextHtml } from "@/domain/rich-text";
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Undo2,
  Redo2,
  Indent,
  Outdent,
  Quote,
  RemoveFormatting,
} from "lucide-react";

interface RichTextEditorProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  minHeight?: string;
}

export function RichTextEditor({
  value,
  onChange,
  placeholder = "Ketik isi naskah surat resmi di sini...",
  minHeight = "280px",
}: RichTextEditorProps) {
  const editorRef = React.useRef<HTMLDivElement>(null);
  const [selectedFont, setSelectedFont] = React.useState("SIG Text");
  const [selectedSize, setSelectedSize] = React.useState("3"); // 3 = normal in execCommand

  const selection = React.useRef<Range | null>(null);
  const initialized = React.useRef(false);
  const lastEmitted = React.useRef(value);
  const composing = React.useRef(false);
  const remember = React.useCallback(() => {
    const current = window.getSelection();
    if (current?.rangeCount && editorRef.current?.contains(current.anchorNode))
      selection.current = current.getRangeAt(0).cloneRange();
  }, []);
  React.useEffect(() => {
    document.addEventListener("selectionchange", remember);
    return () => document.removeEventListener("selectionchange", remember);
  }, [remember]);
  React.useEffect(() => {
    const editor = editorRef.current;
    if (editor && (!initialized.current || value !== lastEmitted.current)) {
      const safe = sanitizeLetterHtml(value);
      if (editor.innerHTML !== safe) editor.innerHTML = safe;
      initialized.current = true;
      lastEmitted.current = value;
    }
  }, [value]);
  const publish = () => {
    if (!editorRef.current || composing.current) return;
    const html = editorRef.current.innerHTML;
    if (html !== lastEmitted.current) {
      lastEmitted.current = html;
      onChange(html);
    }
  };
  const exec = (command: string, arg?: string) => {
    editorRef.current?.focus();
    const current = window.getSelection();
    if (
      selection.current &&
      editorRef.current?.contains(selection.current.commonAncestorContainer)
    ) {
      current?.removeAllRanges();
      current?.addRange(selection.current);
    }
    document.execCommand(command, false, arg);
    if (editorRef.current) {
      remember();
      publish();
    }
  };
  function currentList() {
    const anchor = window.getSelection()?.anchorNode || selection.current?.startContainer;
    const element = anchor instanceof Element ? anchor : anchor?.parentElement;
    const list = element?.closest<HTMLOListElement | HTMLUListElement>("ol,ul");
    return list && editorRef.current?.contains(list) ? list : null;
  }

  function formatList(format: string, ordered: boolean) {
    if (!format) return;
    editorRef.current?.focus();
    const current = window.getSelection();
    if (selection.current && editorRef.current?.contains(selection.current.commonAncestorContainer)) {
      current?.removeAllRanges();
      current?.addRange(selection.current);
    }
    const tag = ordered ? "OL" : "UL";
    if (currentList()?.tagName !== tag) exec(ordered ? "insertOrderedList" : "insertUnorderedList");
    const list = currentList();
    if (list?.tagName === tag) {
      list.style.listStyleType = format;
      publish();
    }
  }

  function changeNumberStart(mode: string) {
    const list = currentList();
    if (!(list instanceof HTMLOListElement)) return;
    if (mode === "restart") list.start = 1;
    if (mode === "continue") {
      let previous = list.previousElementSibling;
      while (previous && previous.tagName !== "OL") previous = previous.previousElementSibling;
      if (previous instanceof HTMLOListElement) list.start = Math.min(9999, previous.start + previous.children.length);
    }
    publish();
  }

  const [tableOpen, setTableOpen] = React.useState(false);
  const [rows, setRows] = React.useState(2);
  const [columns, setColumns] = React.useState(2);

  function insertTable() {
    const rowCount = Math.max(1, Math.min(20, Math.floor(rows) || 1));
    const columnCount = Math.max(1, Math.min(12, Math.floor(columns) || 1));
    const row = "<tr>" + "<td><br></td>".repeat(columnCount) + "</tr>";
    exec("insertHTML", "<table><tbody>" + row.repeat(rowCount) + "</tbody></table><p><br></p>");
    setTableOpen(false);
  }

  function editTable(action: string) {
    const anchor = selection.current?.startContainer;
    const element = anchor instanceof Element ? anchor : anchor?.parentElement;
    const cell = element?.closest<HTMLTableCellElement>("td,th");
    const row = cell?.parentElement as HTMLTableRowElement | undefined;
    const table = cell?.closest<HTMLTableElement>("table");
    if (!cell || !row || !table || !editorRef.current?.contains(table)) return;
    const index = cell.cellIndex;
    const merged = Array.from(table.rows).some(r => Array.from(r.cells).some(c => c.colSpan > 1 || c.rowSpan > 1));
    const addCell = (target: HTMLTableRowElement, column: number) => {
      const added = target.insertCell(column);
      added.append(document.createElement("br"));
      return added;
    };
    const width = /^width-(10|15|20|25|30|40|50|60|75|100)$/.exec(action);
    if (width) {
      cell.style.width = width[1] + "%";
    } else if (action === "delete-table") {
      const replacement = document.createElement("p");
      replacement.append(document.createElement("br"));
      table.replaceWith(replacement);
    } else if (action === "merge") {
      const next = row.cells[index + 1];
      if (!next || cell.rowSpan !== 1 || next.rowSpan !== 1 || cell.colSpan + next.colSpan > 20) return;
      cell.colSpan += next.colSpan;
      cell.append(document.createElement("br"), ...Array.from(next.childNodes));
      next.remove();
    } else if (action === "split" && cell.rowSpan === 1) {
      const span = cell.colSpan;
      cell.colSpan = 1;
      for (let column = 1; column < span; column++) addCell(row, index + column);
    } else if (!merged && action === "add-row" && table.rows.length < 20) {
      const added = table.insertRow(row.rowIndex + 1);
      for (const _cell of row.cells) addCell(added, -1);
    } else if (!merged && action === "delete-row" && table.rows.length > 1) {
      row.remove();
    } else if (!merged && action === "add-column" && row.cells.length < 12) {
      for (const target of table.rows) addCell(target, index + 1);
    } else if (!merged && action === "delete-column" && row.cells.length > 1) {
      for (const target of table.rows) if (target.cells[index]) target.deleteCell(index);
    } else {
      return;
    }
    publish();
  }

  function formatParagraph(property: "lineHeight" | "marginBottom", value: string) {
    const anchor = selection.current?.startContainer;
    const element = anchor instanceof Element ? anchor : anchor?.parentElement;
    const paragraph = element?.closest<HTMLElement>("p,div,li");
    if (paragraph && paragraph !== editorRef.current && editorRef.current?.contains(paragraph)) {
      paragraph.style[property] = value;
      publish();
    }
  }

  const handleInput = () => {
    if (editorRef.current) {
      publish();
    }
  };

  const handleFontChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const font = e.target.value;
    setSelectedFont(font);
    exec("fontName", font);
  };

  const handleSizeChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const size = e.target.value;
    setSelectedSize(size);
    exec("fontSize", size);
  };

  return (
    <div className="w-full border border-[#C9C9C3] rounded-xl overflow-hidden bg-white shadow-xs focus-within:ring-2 focus-within:ring-brand-red/25 focus-within:border-brand-red transition-all">
      {/* Toolbar Gaya Gmail */}
      <div
        role="toolbar"
        aria-label="Format isi surat"
        onMouseDown={(e) => {
          if ((e.target as HTMLElement).closest("button")) e.preventDefault();
          else remember();
        }}
        className="flex flex-wrap items-center gap-1 p-2 bg-[#F6F6F4] border-b border-[#E4E4E0] select-none text-neutral-700"
      >
        {/* Undo & Redo */}
        <div className="flex items-center gap-0.5 pr-1 border-r border-neutral-300">
          <button
            type="button"
            onClick={() => exec("undo")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-600 hover:text-neutral-900 transition-colors"
            title="Urungkan (Undo)"
          >
            <Undo2 className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("redo")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-600 hover:text-neutral-900 transition-colors"
            title="Ulangi (Redo)"
          >
            <Redo2 className="w-4 h-4" />
          </button>
        </div>

        {/* Pilihan Font */}
        <select
          value={selectedFont}
          onChange={handleFontChange}
          className="h-7 px-2 text-xs bg-white border border-[#D5D5CF] rounded hover:bg-neutral-50 text-neutral-800 focus:outline-none cursor-pointer font-medium"
          title="Jenis Font"
        >
          <option value="SIG Text">SIG Text (Resmi SIG)</option>
          <option value="Arial">Sans Serif (Arial)</option>
          <option value="Times New Roman">Serif (Times New Roman)</option>
          <option value="Courier New">Monospace (Courier)</option>
          <option value="Georgia">Georgia</option>
        </select>

        {/* Ukuran Font */}
        <select
          value={selectedSize}
          onChange={handleSizeChange}
          className="h-7 px-2 text-xs bg-white border border-[#D5D5CF] rounded hover:bg-neutral-50 text-neutral-800 focus:outline-none cursor-pointer"
          title="Ukuran Font"
        >
          <option value="2">Kecil</option>
          <option value="3">Normal</option>
          <option value="4">Besar</option>
          <option value="5">Sangat Besar</option>
        </select>

        {/* Pemisah */}
        <div className="h-5 w-px bg-neutral-300 mx-0.5" />

        {/* Format Teks: Bold, Italic, Underline, Strike */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => exec("bold")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 font-bold transition-colors"
            title="Tebal (Ctrl+B)"
          >
            <Bold className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("italic")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 italic transition-colors"
            title="Miring (Ctrl+I)"
          >
            <Italic className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("underline")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 underline transition-colors"
            title="Garis Bawah (Ctrl+U)"
          >
            <Underline className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("strikeThrough")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 transition-colors"
            title="Coret"
          >
            <Strikethrough className="w-4 h-4" />
          </button>
        </div>

        {/* Pemisah */}
        <div className="h-5 w-px bg-neutral-300 mx-0.5" />

        {/* Perataan Teks (Alignment) */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => exec("justifyLeft")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 transition-colors"
            title="Rata Kiri"
          >
            <AlignLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("justifyCenter")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 transition-colors"
            title="Rata Tengah"
          >
            <AlignCenter className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("justifyRight")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 transition-colors"
            title="Rata Kanan"
          >
            <AlignRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("justifyFull")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 transition-colors"
            title="Rata Kanan-Kiri (Justify)"
          >
            <AlignJustify className="w-4 h-4" />
          </button>
        </div>

        {/* Pemisah */}
        <div className="h-5 w-px bg-neutral-300 mx-0.5" />

        {/* Daftar (List) & Indentasi */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => exec("insertOrderedList")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 transition-colors"
            title="Daftar Bernomor (1, 2, 3)"
          >
            <ListOrdered className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("insertUnorderedList")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 transition-colors"
            title="Daftar Poin (Bullet)"
          >
            <List className="w-4 h-4" />
          </button>
          <select aria-label="Format penomoran" value="" onChange={(event)=>formatList(event.target.value,true)}>
            <option value="">Format angka</option>
            <option value="decimal">1, 2, 3</option>
            <option value="lower-alpha">a, b, c</option>
            <option value="upper-alpha">A, B, C</option>
            <option value="lower-roman">i, ii, iii</option>
            <option value="upper-roman">I, II, III</option>
          </select>
          <select aria-label="Lanjutkan atau ulangi penomoran" value="" onChange={event=>changeNumberStart(event.target.value)}>
            <option value="">Urutan</option><option value="restart">Mulai ulang dari 1</option><option value="continue">Lanjutkan daftar sebelumnya</option>
          </select>
          <select aria-label="Simbol bullet" value="" onChange={(event)=>formatList(event.target.value,false)}>
            <option value="">Simbol</option>
            <option value="disc">•</option>
            <option value="circle">◦</option>
            <option value="square">▪</option>
          </select>
          <button
            type="button"
            onClick={() => exec("outdent")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 transition-colors"
            title="Kurangi Indentasi"
          >
            <Outdent className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => exec("indent")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-800 transition-colors"
            title="Tambah Indentasi"
          >
            <Indent className="w-4 h-4" />
          </button>
        </div>

        {/* Hapus Format */}
        <div className="ml-auto pl-1">
          <button
            type="button"
            onClick={() => exec("removeFormat")}
            className="p-1.5 rounded hover:bg-neutral-200/80 text-neutral-500 hover:text-neutral-800 transition-colors"
            title="Hapus Pemformatan"
          >
            <RemoveFormatting className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b bg-neutral-50 px-2 py-1 text-sm" onMouseDown={remember}>
        <button type="button" className="min-h-9 rounded border px-2" aria-expanded={tableOpen} onClick={()=>setTableOpen(open=>!open)}>Sisipkan Tabel</button>
        <select aria-label="Ubah tabel" value="" onChange={event=>editTable(event.target.value)}>
          <option value="">Ubah tabel</option>
          <option value="add-row">Tambah baris</option><option value="delete-row">Hapus baris</option>
          <option value="add-column">Tambah kolom</option><option value="delete-column">Hapus kolom</option>
          <option value="merge">Gabung dengan sel kanan</option><option value="split">Pisahkan sel horizontal</option>
          {[10,15,20,25,30,40,50,60,75,100].map(width=><option key={width} value={`width-${width}`}>Lebar sel {width}%</option>)}
          <option value="delete-table">Hapus tabel</option>
        </select>
        <select aria-label="Spasi baris" value="" onChange={event=>formatParagraph("lineHeight",event.target.value)}>
          <option value="">Spasi baris</option>{["1","1.15","1.5","2"].map(value=><option key={value}>{value}</option>)}
        </select>
        <select aria-label="Spasi setelah paragraf" value="" onChange={event=>formatParagraph("marginBottom",event.target.value)}>
          <option value="">Spasi paragraf</option>{["0pt","6pt","12pt"].map(value=><option key={value}>{value}</option>)}
        </select>
        {tableOpen && <div className="flex flex-wrap items-center gap-2">
          <label>Baris <input type="number" className="w-14 rounded border px-1" min={1} max={20} value={rows} onChange={event=>setRows(event.target.valueAsNumber || 1)}/></label>
          <label>Kolom <input type="number" className="w-14 rounded border px-1" min={1} max={12} value={columns} onChange={event=>setColumns(event.target.valueAsNumber || 1)}/></label>
          <button type="button" className="min-h-9 rounded border px-2" onClick={insertTable}>Sisipkan</button>
        </div>}
      </div>

      {/* Area Naskah Dokumen Luas (Editable Canvas) */}
      <div
        ref={editorRef}
        id="letter-content"
        role="textbox"
        aria-label="Isi surat"
        aria-multiline="true"
        contentEditable
        translate="no"
        suppressContentEditableWarning
        tabIndex={0}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => { composing.current = false; publish(); }}
        onPaste={(e) => {
          e.preventDefault();
          const html = e.clipboardData.getData("text/html");
          exec(
            "insertHTML",
            html
              ? sanitizeLetterHtml(html)
              : plainTextHtml(e.clipboardData.getData("text/plain")),
          );
        }}
        onDrop={(e) => {
          e.preventDefault();
          exec(
            "insertHTML",
            plainTextHtml(e.dataTransfer.getData("text/plain")),
          );
        }}
        onKeyDown={(event)=>{
          if(event.key!=="Tab" || !currentList())return;
          event.preventDefault();
          exec(event.shiftKey?"outdent":"indent");
        }}
        onInput={handleInput}
        style={{
          minHeight,
          fontFamily: "'SIG Text', var(--font-inter), sans-serif",
        }}
        className="p-4 sm:p-5 outline-none text-neutral-900 text-sm sm:text-base leading-relaxed overflow-y-auto max-h-[550px] [&_ol]:list-decimal [&_ul]:list-disc [&_ol]:ps-6 [&_ul]:ps-6 [&_li]:list-item [&_table]:w-full [&_table]:border-collapse [&_td]:border [&_td]:p-1 [&_th]:border [&_th]:p-1 font-sans focus:outline-none"
        data-placeholder={placeholder}
      />
    </div>
  );
}
