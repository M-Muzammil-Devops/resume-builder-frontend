/**
 * Tiny Office Open XML writers (DOCX, XLSX, PPTX) on top of fflate. Only what PDF to Word / Excel /
 * PowerPoint need, so no heavy Office library is shipped to the browser.
 */
import { strToU8, zipSync, type Zippable } from "fflate";

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
export const esc = (t: string) =>
  t
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
const u8 = (s: string) => strToU8(s);
const RTL = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships";

function rels(list: Array<[string, string, string]>) {
  return `${XML}<Relationships xmlns="${PKG_REL}">${list.map(([id, type, target]) => `<Relationship Id="${id}" Type="${REL}/${type}" Target="${target}"/>`).join("")}</Relationships>`;
}

function zip(files: Record<string, Uint8Array>): Uint8Array {
  const z: Zippable = {};
  for (const [k, v] of Object.entries(files)) z[k] = [v, { level: /\.(jpe?g|png)$/.test(k) ? 0 : 6 }];
  return zipSync(z);
}

// ---------------------------------------------------------------- DOCX

export type DocRun = { text: string; bold?: boolean; italic?: boolean; size?: number; font?: string };
export type DocBlock =
  | { type: "p"; runs: DocRun[]; heading?: 1 | 2 | 3; align?: "left" | "center" | "right"; indent?: number; indentRight?: number; spaceAfter?: number; tabRight?: number }
  | { type: "img"; bytes: Uint8Array; w: number; h: number }
  | { type: "break" }
  /** ends the current section (continuous) with `cols` columns (BUG-1680) */
  | { type: "section"; cols: number; gap?: number }
  | { type: "colbreak" }
  /** BUG-1680: text laid out in a grid -> a borderless Word table (cells of runs, column widths in pt) */
  | { type: "table"; rows: DocRun[][][]; widths: number[]; indent?: number };

export function buildDocx(blocks: DocBlock[], page: { w: number; h: number; margin: number; font?: string }): Uint8Array {
  const baseFont = page.font || "Calibri";
  const runXml = (r: DocRun, rtl: boolean) => {
    const f = r.font && r.font !== baseFont ? esc(r.font) : "";
    const rpr = [f ? `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:cs="${f}"/>` : "", r.bold ? "<w:b/><w:bCs/>" : "", r.italic ? "<w:i/><w:iCs/>" : "", r.size ? `<w:sz w:val="${Math.round(r.size * 2)}"/><w:szCs w:val="${Math.round(r.size * 2)}"/>` : "", rtl ? "<w:rtl/>" : ""].join("");
    if (r.text === "\t") return `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ""}<w:tab/></w:r>`;
    return `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ""}<w:t xml:space="preserve">${esc(r.text)}</w:t></w:r>`;
  };
  const media: Record<string, Uint8Array> = {};
  const relList: Array<[string, string, string]> = [["rId1", "styles", "styles.xml"]];
  let img = 0;
  const body: string[] = [];
  const tw0 = (pt: number) => Math.round(pt * 20);
  let colBreak = false;
  const pg = () => `<w:pgSz w:w="${tw0(page.w)}" w:h="${tw0(page.h)}"${page.w > page.h ? ' w:orient="landscape"' : ""}/><w:pgMar w:top="${tw0(page.margin)}" w:right="${tw0(page.margin)}" w:bottom="${tw0(page.margin)}" w:left="${tw0(page.margin)}" w:header="0" w:footer="0" w:gutter="0"/>`;
  for (const b of blocks) {
    if (b.type === "break") {
      body.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
      continue;
    }
    if (b.type === "colbreak") {
      colBreak = true; // put on the next paragraph, so column 2 does not start with an empty line
      continue;
    }
    if (b.type === "section") {
      body.push(`<w:p><w:pPr><w:sectPr><w:type w:val="continuous"/>${pg()}<w:cols w:num="${b.cols}" w:space="${tw0(b.gap ?? 18)}"/></w:sectPr></w:pPr></w:p>`);
      continue;
    }
    if (b.type === "table") {
      const grid = b.widths.map((w) => `<w:gridCol w:w="${tw0(w)}"/>`).join("");
      const none = ["top", "left", "bottom", "right", "insideH", "insideV"].map((k) => `<w:${k} w:val="none" w:sz="0" w:space="0" w:color="auto"/>`).join("");
      const rows = b.rows
        .map((row) => {
          const cells = b.widths
            .map((w, i) => {
              const runs = row[i] ?? [];
              const rtl = RTL.test(runs.map((r) => r.text).join(""));
              return `<w:tc><w:tcPr><w:tcW w:w="${tw0(w)}" w:type="dxa"/></w:tcPr><w:p><w:pPr><w:pStyle w:val="TableParagraph"/>${rtl ? "<w:bidi/>" : ""}</w:pPr>${runs.map((r) => runXml(r, rtl)).join("")}</w:p></w:tc>`;
            })
            .join("");
          return `<w:tr>${cells}</w:tr>`;
        })
        .join("");
      body.push(`<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/>${b.indent ? `<w:tblInd w:w="${tw0(b.indent)}" w:type="dxa"/>` : ""}<w:tblBorders>${none}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="0" w:type="dxa"/><w:right w:w="58" w:type="dxa"/></w:tblCellMar><w:tblLook w:val="0000"/></w:tblPr><w:tblGrid>${grid}</w:tblGrid>${rows}</w:tbl><w:p><w:pPr><w:spacing w:after="0"/></w:pPr></w:p>`);
      continue;
    }
    if (b.type === "img") {
      img++;
      const id = `rIdImg${img}`;
      media[`word/media/image${img}.jpg`] = b.bytes;
      relList.push([id, "image", `media/image${img}.jpg`]);
      const cx = Math.round(b.w * 12700);
      const cy = Math.round(b.h * 12700);
      body.push(
        `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${img}" name="Page image ${img}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${img}" name="image${img}.jpg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
      );
      continue;
    }
    const text = b.runs.map((r) => r.text).join("");
    const rtl = RTL.test(text);
    const ppr = [
      `<w:pStyle w:val="${b.heading ? `Heading${b.heading}` : "BodyText"}"/>`,
      rtl ? "<w:bidi/>" : "",
      b.tabRight ? `<w:tabs><w:tab w:val="right" w:pos="${Math.round(b.tabRight * 20)}"/></w:tabs>` : "",
      b.spaceAfter !== undefined ? `<w:spacing w:after="${Math.round(b.spaceAfter * 20)}"/>` : "",
      // indent / align are physical (page left / right); in a bidi paragraph Word's left / right mean start / end
      b.indent || b.indentRight ? `<w:ind${(rtl ? b.indentRight : b.indent) ? ` w:left="${Math.round((rtl ? b.indentRight! : b.indent!) * 20)}"` : ""}${(rtl ? b.indent : b.indentRight) ? ` w:right="${Math.round((rtl ? b.indent! : b.indentRight!) * 20)}"` : ""}/>` : "",
      b.align === "center" ? '<w:jc w:val="center"/>' : rtl ? (b.align === "left" ? '<w:jc w:val="right"/>' : "") : b.align === "right" ? '<w:jc w:val="right"/>' : "",
    ].join("");
    const runs = b.runs.map((r) => runXml(r, rtl)).join("");
    body.push(`<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ""}${colBreak ? '<w:r><w:br w:type="column"/></w:r>' : ""}${runs}</w:p>`);
    colBreak = false;
  }
  const tw = (pt: number) => Math.round(pt * 20);
  const m = tw(page.margin);
  const doc = `${XML}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="${REL}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body.join("")}<w:sectPr><w:pgSz w:w="${tw(page.w)}" w:h="${tw(page.h)}"${page.w > page.h ? ' w:orient="landscape"' : ""}/><w:pgMar w:top="${m}" w:right="${m}" w:bottom="${m}" w:left="${m}" w:header="0" w:footer="0" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const heading = (n: number, size: number) =>
    `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr></w:style>`;
  const styles = `${XML}<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${esc(baseFont)}" w:hAnsi="${esc(baseFont)}" w:eastAsia="${esc(baseFont)}" w:cs="${esc(baseFont)}"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US" w:bidi="ur-PK"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="264" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="BodyText"><w:name w:val="Body Text"/><w:basedOn w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="TableParagraph"><w:name w:val="Table Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="40"/></w:pPr></w:style>${heading(1, 36)}${heading(2, 30)}${heading(3, 26)}</w:styles>`;
  const types = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`;
  return zip({
    "[Content_Types].xml": u8(types),
    "_rels/.rels": u8(rels([["rId1", "officeDocument", "word/document.xml"]])),
    "word/document.xml": u8(doc),
    "word/styles.xml": u8(styles),
    "word/_rels/document.xml.rels": u8(rels(relList)),
    ...media,
  });
}

// ---------------------------------------------------------------- XLSX

export type Cell = string | number | null;
export type Sheet = { name: string; rows: Cell[][]; boldRows?: Set<number> };

const colName = (i: number) => {
  let s = "";
  let n = i + 1;
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
};

export function buildXlsx(sheets: Sheet[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  const used = new Set<string>();
  const names = sheets.map((sh, i) => {
    let n = sh.name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31).trim() || `Sheet${i + 1}`;
    while (used.has(n.toLowerCase())) n = `${n.slice(0, 28)} ${i + 1}`;
    used.add(n.toLowerCase());
    return n;
  });
  sheets.forEach((sh, si) => {
    const widths: number[] = [];
    const rows = sh.rows
      .map((row, ri) => {
        const cells = row
          .map((v, ci) => {
            if (v === null || v === "") return "";
            const ref = `${colName(ci)}${ri + 1}`;
            const len = String(v).length;
            widths[ci] = Math.max(widths[ci] ?? 8, Math.min(60, len + 2));
            const st = sh.boldRows?.has(ri) ? ' s="1"' : "";
            if (typeof v === "number" && Number.isFinite(v)) return `<c r="${ref}"${st}><v>${v}</v></c>`;
            return `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`;
          })
          .join("");
        return `<row r="${ri + 1}">${cells}</row>`;
      })
      .join("");
    const cols = widths.length ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w ?? 10}" customWidth="1"/>`).join("")}</cols>` : "";
    files[`xl/worksheets/sheet${si + 1}.xml`] = u8(`${XML}<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${cols}<sheetData>${rows}</sheetData></worksheet>`);
  });
  const wb = `${XML}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${REL}"><sheets>${names.map((n, i) => `<sheet name="${esc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`;
  const wbRels = rels([...sheets.map((_, i) => [`rId${i + 1}`, "worksheet", `worksheets/sheet${i + 1}.xml`] as [string, string, string]), ["rIdStyles", "styles", "styles.xml"]]);
  const styles = `${XML}<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const types = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`;
  return zip({
    "[Content_Types].xml": u8(types),
    "_rels/.rels": u8(rels([["rId1", "officeDocument", "xl/workbook.xml"]])),
    "xl/workbook.xml": u8(wb),
    "xl/_rels/workbook.xml.rels": u8(wbRels),
    "xl/styles.xml": u8(styles),
    ...files,
  });
}

// ---------------------------------------------------------------- PPTX

const THEME = `${XML}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="Office"><a:themeElements><a:clrScheme name="Office"><a:dk1><a:sysClr val="windowText" lastClr="000000"/></a:dk1><a:lt1><a:sysClr val="window" lastClr="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="44546A"/></a:dk2><a:lt2><a:srgbClr val="E7E6E6"/></a:lt2><a:accent1><a:srgbClr val="4472C4"/></a:accent1><a:accent2><a:srgbClr val="ED7D31"/></a:accent2><a:accent3><a:srgbClr val="A5A5A5"/></a:accent3><a:accent4><a:srgbClr val="FFC000"/></a:accent4><a:accent5><a:srgbClr val="5B9BD5"/></a:accent5><a:accent6><a:srgbClr val="70AD47"/></a:accent6><a:hlink><a:srgbClr val="0563C1"/></a:hlink><a:folHlink><a:srgbClr val="954F72"/></a:folHlink></a:clrScheme><a:fontScheme name="Office"><a:majorFont><a:latin typeface="Calibri Light"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme><a:fmtScheme name="Office"><a:fillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:fillStyleLst><a:lnStyleLst><a:ln w="6350"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="12700"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln><a:ln w="19050"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln></a:lnStyleLst><a:effectStyleLst><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle><a:effectStyle><a:effectLst/></a:effectStyle></a:effectStyleLst><a:bgFillStyleLst><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:bgFillStyleLst></a:fmtScheme></a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;
const NS_P = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const EMPTY_TREE = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';

/** A text box on a slide, in PDF points from the page's top-left. */
/**
 * BUG-1724: complex-script face for Urdu / Arabic slide text. Times New Roman has the Arabic-script
 * letters on Windows / macOS and maps to a font with them under LibreOffice; "Arial" maps to Arimo
 * there (no Arabic), so LibreOffice drew every letter in its isolated form.
 */
const RTL_CS = "Times New Roman";

export type SlideText = { x: number; y: number; w: number; h: number; rtl: boolean; runs: Array<{ text: string; size: number; bold: boolean; font: string; color: string }> };
export type SlideIn = { bytes: Uint8Array; w: number; h: number; texts?: SlideText[]; lossy?: number };

function textBox(t: SlideText, id: number, ox: number, oy: number, f: number): string {
  const E = 12700;
  const x = Math.round(ox + t.x * E * f);
  const y = Math.round(oy + t.y * E * f);
  const cx = Math.max(E, Math.round(t.w * E * f * 1.06 + 2 * E));
  const cy = Math.max(E, Math.round(t.h * E * f));
  const runs = t.runs
    .filter((r) => r.text)
    .map(
      (r) =>
        `<a:r><a:rPr lang="${t.rtl ? "ur-PK" : "en-US"}" sz="${Math.max(100, Math.round(r.size * f * 100))}"${r.bold ? ' b="1"' : ""} dirty="0"><a:solidFill><a:srgbClr val="${r.color}"/></a:solidFill><a:latin typeface="${esc(r.font)}"/><a:cs typeface="${t.rtl ? RTL_CS : esc(r.font)}"/></a:rPr><a:t>${esc(r.text)}</a:t></a:r>`
    )
    .join("");
  return `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Text ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${t.rtl ? x - Math.round(t.w * E * f * 0.06 + 2 * E) : x}" y="${y}"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" rtlCol="0" anchor="t"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr${t.rtl ? ' rtl="1" algn="r"' : ""}/>${runs}</a:p></p:txBody></p:sp>`;
}

/**
 * One slide per page: the picture (JPEG) fitted and centred, plus editable text boxes when given
 * (BUG-1679). Slide size from the first page.
 */
export function buildPptx(slides: SlideIn[], size: { w: number; h: number }): Uint8Array {
  const E = 12700;
  // PowerPoint allows 1 in to 56 in slides: scale big pages down.
  const k = Math.min(1, (56 * 72) / Math.max(size.w, size.h));
  const cx = Math.max(914400, Math.round(size.w * k * E));
  const cy = Math.max(914400, Math.round(size.h * k * E));
  const files: Record<string, Uint8Array> = {};
  slides.forEach((sl, i) => {
    const n = i + 1;
    const fit = Math.min(cx / (sl.w * E), cy / (sl.h * E));
    const w = Math.round(sl.w * E * fit);
    const h = Math.round(sl.h * E * fit);
    const x = Math.round((cx - w) / 2);
    const y = Math.round((cy - h) / 2);
    files[`ppt/media/image${n}.jpg`] = sl.bytes;
    files[`ppt/slides/slide${n}.xml`] = u8(
      `${XML}<p:sld ${NS_P}><p:cSld>${EMPTY_TREE}<p:pic><p:nvPicPr><p:cNvPr id="2" name="Page ${n}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="rId2"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>${(sl.texts ?? []).map((t, k) => textBox(t, k + 3, x, y, fit)).join("")}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>`
    );
    files[`ppt/slides/_rels/slide${n}.xml.rels`] = u8(rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", "image", `../media/image${n}.jpg`]]));
  });
  const pres = `${XML}<p:presentation ${NS_P} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst><p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 3}"/>`).join("")}</p:sldIdLst><p:sldSz cx="${cx}" cy="${cy}"/><p:notesSz cx="6858000" cy="9144000"/><p:defaultTextStyle/></p:presentation>`;
  const presRels = rels([["rId1", "slideMaster", "slideMasters/slideMaster1.xml"], ["rId2", "theme", "theme/theme1.xml"], ...slides.map((_, i) => [`rId${i + 3}`, "slide", `slides/slide${i + 1}.xml`] as [string, string, string])]);
  const master = `${XML}<p:sldMaster ${NS_P}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg>${EMPTY_TREE}</p:spTree></p:cSld><p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst><p:txStyles><p:titleStyle/><p:bodyStyle/><p:otherStyle/></p:txStyles></p:sldMaster>`;
  const layout = `${XML}<p:sldLayout ${NS_P} type="blank" preserve="1"><p:cSld name="Blank">${EMPTY_TREE}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`;
  const types = `${XML}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpg" ContentType="image/jpeg"/><Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/><Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/><Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/><Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>${slides.map((_, i) => `<Override PartName="/ppt/slides/slide${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`).join("")}</Types>`;
  return zip({
    "[Content_Types].xml": u8(types),
    "_rels/.rels": u8(rels([["rId1", "officeDocument", "ppt/presentation.xml"]])),
    "ppt/presentation.xml": u8(pres),
    "ppt/_rels/presentation.xml.rels": u8(presRels),
    "ppt/slideMasters/slideMaster1.xml": u8(master),
    "ppt/slideMasters/_rels/slideMaster1.xml.rels": u8(rels([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", "theme", "../theme/theme1.xml"]])),
    "ppt/slideLayouts/slideLayout1.xml": u8(layout),
    "ppt/slideLayouts/_rels/slideLayout1.xml.rels": u8(rels([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]])),
    "ppt/theme/theme1.xml": u8(THEME),
    ...files,
  });
}
