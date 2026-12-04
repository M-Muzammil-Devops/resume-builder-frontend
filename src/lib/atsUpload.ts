/** ATS Checker: reads an uploaded PDF or DOCX in the browser (nothing is uploaded to a server). */
import { unzipSync } from "fflate";

export const ATS_MAX_BYTES = 5 * 1024 * 1024;
const MAX_PAGES = 12;
const MAX_XML_BYTES = 12 * 1024 * 1024;

export type UploadKind = "pdf" | "docx";

export class AtsFileError extends Error {}

/** Decides the file type from the first bytes (the name is only a hint, a renamed file is rejected). */
export function sniffKind(bytes: Uint8Array, name: string): UploadKind | null {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const head = String.fromCharCode(...bytes.slice(0, 5));
  if (head.startsWith("%PDF-") && ext === "pdf") return "pdf";
  if (head.startsWith("PK\u0003\u0004") && ext === "docx") return "docx";
  return null;
}

/** Message when the name or the first bytes are not a real PDF/DOCX (a renamed .txt must not look like a PDF). */
export function invalidUploadMessage(bytes: Uint8Array, name: string): string {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const head = String.fromCharCode(...bytes.slice(0, 5));
  if (ext === "pdf" && !head.startsWith("%PDF-")) return "This file isn't a valid PDF.";
  if ((ext === "docx" || ext === "doc") && !head.startsWith("PK\u0003\u0004")) return "This file isn't a valid Word document (DOCX).";
  return "Upload a PDF or DOCX file (.pdf or .docx).";
}

const unxml = (s: string) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n: string) => (Number(n) > 0 && Number(n) < 0x10ffff ? String.fromCodePoint(Number(n)) : ""))
    .replace(/&#x([0-9a-f]+);/gi, (_, n: string) => (parseInt(n, 16) > 0 && parseInt(n, 16) < 0x10ffff ? String.fromCodePoint(parseInt(n, 16)) : ""))
    .replace(/&amp;/g, "&");

/** word/document.xml -> plain lines. Paragraphs become lines, list items get a bullet, tabs and breaks become spaces/newlines. */
export function docxXmlToText(xml: string): string {
  return xml
    .split(/<\/w:p>/)
    .map((p) => {
      let text = "";
      const re = /<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:tab\s*\/>|<w:br\s*\/>/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(p))) text += m[1] !== undefined ? m[1] : m[0].startsWith("<w:tab") ? " " : "\n";
      const bullet = /<w:numPr>|<w:pStyle w:val="List/.test(p) ? "• " : "";
      return text.trim() ? bullet + unxml(text.trim()) : "";
    })
    .filter(Boolean)
    .join("\n");
}

function readDocx(bytes: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => f.name === "word/document.xml" && f.originalSize <= MAX_XML_BYTES });
  } catch {
    throw new AtsFileError("This DOCX could not be read. It may be damaged.");
  }
  const xml = files["word/document.xml"];
  if (!xml) throw new AtsFileError("This DOCX has no readable text.");
  return docxXmlToText(new TextDecoder("utf-8").decode(xml));
}

async function readPdf(bytes: Uint8Array): Promise<string> {
  const { openForRender, closeDoc } = await import("@/lib/pdf/pdfjs");
  let doc;
  try {
    doc = await openForRender(bytes);
  } catch (err) {
    throw new AtsFileError((err as Error).message || "This PDF could not be read.");
  }
  try {
    const out: string[] = [];
    const pages = Math.min(doc.numPages, MAX_PAGES);
    for (let n = 1; n <= pages; n += 1) {
      const page = await doc.getPage(n);
      const tc = await page.getTextContent();
      // content-stream order, which is the order most ATS parsers read a PDF in
      for (const it of tc.items) {
        if (!("str" in it)) continue;
        out.push(it.str);
        if (it.hasEOL) out.push("\n");
        else out.push(" ");
      }
      out.push("\n");
      page.cleanup();
    }
    return out.join("").replace(/ *\n */g, "\n");
  } finally {
    closeDoc(doc);
  }
}

export type ExtractedResume = { text: string; kind: UploadKind; name: string; chars: number };

export async function extractResumeText(file: File): Promise<ExtractedResume> {
  if (file.size > ATS_MAX_BYTES) throw new AtsFileError("That file is over 5 MB. Upload a smaller PDF or DOCX.");
  if (file.size < 200) throw new AtsFileError("That file looks empty.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = sniffKind(bytes, file.name);
  if (!kind) throw new AtsFileError(invalidUploadMessage(bytes, file.name));
  const text = (kind === "pdf" ? await readPdf(bytes) : readDocx(bytes)).trim();
  const letters = text.replace(/[^A-Za-z]/g, "").length;
  if (letters < 80) {
    throw new AtsFileError(
      kind === "pdf"
        ? "This PDF has no selectable text (it is probably a scan or images). That is also what an ATS would see, so it would fail. Export a text PDF and try again."
        : "This file has too little text to check."
    );
  }
  return { text, kind, name: file.name, chars: text.length };
}
