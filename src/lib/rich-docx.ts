import { parseDocument } from "htmlparser2";
import { isTag, isText, type Element, type AnyNode } from "domhandler";
import {
  sanitizeLetterHtml,
  safeStyles,
  escapeText,
} from "../domain/rich-text";
function listMarker(index: number, format: string) {
  if (format === "lower-alpha" || format === "upper-alpha") {
    let letters = "";
    for (let n = index; n > 0; n = Math.floor((n - 1) / 26)) {
      letters = String.fromCharCode(97 + (n - 1) % 26) + letters;
    }
    return format === "upper-alpha" ? letters.toUpperCase() : letters;
  }
  if ((format === "lower-roman" || format === "upper-roman") && index <= 3999) {
    let roman = "";
    for (const [value, symbol] of [[1000,"M"],[900,"CM"],[500,"D"],[400,"CD"],[100,"C"],[90,"XC"],[50,"L"],[40,"XL"],[10,"X"],[9,"IX"],[5,"V"],[4,"IV"],[1,"I"]] as const) {
      roman += symbol.repeat(Math.floor(index / value));
      index %= value;
    }
    return format === "lower-roman" ? roman.toLowerCase() : roman;
  }
  return String(index);
}
type Style = {
  font?: string;
  size?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  align?: string;
  indent?: number;
  line?: number;
  after?: number;
};
export function richTextDocx(html: string, font = "SIG Text") {
  return richTextDocxBlocks(html, font).join("");
}

export function richTextDocxBlocks(html: string, font: string | null = "SIG Text", alignFirstList = false) {
  const paragraphs: string[] = [];
  let runs: string[] = [];
  const defaults: Style = font ? { font, size: 22, align: "left", indent: 0, after: 140, line: 276 } : {};
  let paragraph: Style = defaults;
  const flush = () => {
    if (runs.length) {
      const alignment = paragraph.align ? `<w:jc w:val="${paragraph.align === "justify" ? "both" : paragraph.align}"/>` : "";
      const indentation = paragraph.indent === undefined ? "" : `<w:ind w:left="${paragraph.indent}"/>`;
      const spacing = paragraph.after !== undefined || paragraph.line !== undefined
        ? `<w:spacing${paragraph.after === undefined ? "" : ` w:after="${paragraph.after}"`}${paragraph.line === undefined ? "" : ` w:line="${paragraph.line}" w:lineRule="auto"`}/>` : "";
      paragraphs.push(`<w:p><w:pPr>${spacing}${indentation}${alignment}</w:pPr>${runs.join("")}</w:p>`);
      runs = [];
    }
  };
  function run(text: string, style: Style, br = false) {
    const pr = `${style.font ? `<w:rFonts w:ascii="${escapeText(style.font)}" w:hAnsi="${escapeText(style.font)}"/>` : ""}${style.size ? `<w:sz w:val="${style.size}"/><w:szCs w:val="${style.size}"/>` : ""}${style.bold ? "<w:b/>" : ""}${style.italic ? "<w:i/>" : ""}${style.underline ? '<w:u w:val="single"/>' : ""}${style.strike ? "<w:strike/>" : ""}`;
    runs.push(
      `<w:r><w:rPr>${pr}</w:rPr>${br ? "<w:br/>" : `<w:t xml:space="preserve">${escapeText(text)}</w:t>`}</w:r>`,
    );
  }
  function walk(
    n: AnyNode,
    base: Style,
    list?: { ordered: boolean; index: number; format: string },
  ) {
    if (isText(n)) {
      if (n.data.trim() || runs.length) run(n.data, base);
      return;
    }
    if (!isTag(n)) return;
    const css = safeStyles(n);
    const s: Style = {
      ...base,
      font: css["font-family"] || base.font,
      size: css["font-size"]
        ? Math.round(parseFloat(css["font-size"]) * 2)
        : base.size,
      bold:
        base.bold ||
        ["b", "strong"].includes(n.name) ||
        css["font-weight"] === "bold",
      italic:
        base.italic ||
        ["i", "em"].includes(n.name) ||
        css["font-style"] === "italic",
      underline:
        base.underline ||
        n.name === "u" ||
        css["text-decoration"]?.includes("underline"),
      strike:
        base.strike ||
        ["s", "strike"].includes(n.name) ||
        css["text-decoration"]?.includes("line-through"),
      align: css["text-align"] || base.align,
      line: css["line-height"] ? Math.round(Number(css["line-height"]) * 240) : base.line,
      after: css["margin-bottom"] ? parseInt(css["margin-bottom"]) * 20 : base.after,
      indent: css["margin-left"]
        ? parseInt(css["margin-left"]) * 15
        : base.indent,
    };
    if (n.name === "blockquote") s.indent = (s.indent || 0) + 360;
    if (n.name === "table") {
      flush();
      paragraphs.push(renderTable(n, s));
      return;
    }
    if (n.name === "br") {
      run("", s, true);
      return;
    }
    if (["ul", "ol"].includes(n.name)) {
      flush();
      const l = { ordered: n.name === "ol", index: Number(n.attribs.start || 1) - 1, format: css["list-style-type"] || "" };
      for (const c of n.children)
        walk(c, { ...s, indent: (s.indent || 0) + (alignFirstList && !list ? 0 : 360) }, l);
      flush();
      return;
    }
    const block = ["p", "div", "li", "blockquote"].includes(n.name);
    if (block) {
      flush();
      paragraph = { ...s };
    }
    if (n.name === "li") {
      const bullet = list?.format === "square" ? "▪" : list?.format === "circle" ? "◦" : "•";
      run(list?.ordered ? `${listMarker(++list.index, list.format)}. ` : `${bullet} `, s);
    }
    for (const c of n.children) walk(c, s, list);
    if (block) {
      if (!runs.length && !n.children.some(child=>isTag(child) && ["ol","ul"].includes(child.name))) run("", s);
      flush();
    }
  }
  function renderTable(table: Element, base: Style) {
    const rows = table.children.filter(isTag).flatMap(child =>
      child.name === "tr" ? [child] : child.children.filter(isTag).filter(row => row.name === "tr")
    );
    const pending = new Map<number, { columns: number; remaining: number }>();
    const outer = paragraph;
    let gridColumns = 1;
    const rendered = rows.map(row => {
      let column = 0;
      const cells: string[] = [];
      function mergeContinuations() {
        for (let span = pending.get(column); span; span = pending.get(column)) {
          cells.push(`<w:tc><w:tcPr><w:gridSpan w:val="${span.columns}"/><w:vMerge/></w:tcPr><w:p/></w:tc>`);
          if (--span.remaining === 0) pending.delete(column);
          column += span.columns;
        }
      }
      for (const cell of row.children.filter(isTag).filter(child => ["td","th"].includes(child.name))) {
        mergeContinuations();
        const columns = Number(cell.attribs.colspan || 1);
        const remaining = Number(cell.attribs.rowspan || 1) - 1;
        if (remaining) pending.set(column, { columns, remaining });
        const css = safeStyles(cell);
        const width = css.width ? `<w:tcW w:type="pct" w:w="${parseInt(css.width) * 50}"/>` : "";
        const start = paragraphs.length;
        const style = { ...base, bold: base.bold || cell.name === "th", align: css["text-align"] || base.align };
        paragraph = style;
        for (const child of cell.children) walk(child, style);
        flush();
        const body = paragraphs.splice(start).join("") || "<w:p/>";
        cells.push(`<w:tc><w:tcPr>${width}<w:gridSpan w:val="${columns}"/>${remaining ? '<w:vMerge w:val="restart"/>' : ""}</w:tcPr>${body}</w:tc>`);
        column += columns;
      }
      mergeContinuations();
      gridColumns = Math.max(gridColumns, column);
      return cells.length ? `<w:tr>${cells.join("")}</w:tr>` : "";
    });
    paragraph = outer;
    const borders = ["top","left","bottom","right","insideH","insideV"].map(side => `<w:${side} w:val="single" w:sz="4" w:color="888888"/>`).join("");
    const grid = "<w:tblGrid>" + "<w:gridCol/>".repeat(gridColumns) + "</w:tblGrid>";
    return rendered.some(Boolean) ? `<w:tbl><w:tblPr><w:tblW w:type="pct" w:w="5000"/><w:tblBorders>${borders}</w:tblBorders></w:tblPr>${grid}${rendered.join("")}</w:tbl>` : "";
  }
  for (const n of parseDocument(sanitizeLetterHtml(html)).children)
    walk(n, defaults);
  flush();
  return paragraphs.filter(Boolean);
}
