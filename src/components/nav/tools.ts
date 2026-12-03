/** Header "Tools" entries. Add future tools here (one list for the landing nav, tool pages and mobile menus). */
export type ToolLink = { href: string; title: string; blurb: string; badge?: string; tone: "a" | "b" | "c" };

export const TOOL_LINKS: ToolLink[] = [
  { href: "/tools/audio-noise-remover", title: "Remove Background Noise", blurb: "Clean noise from any audio or video", badge: "New", tone: "a" },
];

/**
 * PDF tools catalog: 24 tools in 6 groups. Ids match the backend
 * (resume-builder-backend/src/shared/pdfTools.ts). `live` tools work now inside /user/pdf-tools/<slug>;
 * the rest show "Soon" until their batch ships. Removed for good: Compress, OCR, PDF/A, HTML/PowerPoint to PDF,
 * Redact and the AI tools (old links redirect to /).
 */
export type PdfToolIcon =
  | "merge" | "split" | "remove" | "extract" | "organize" | "scan"
  | "repair" | "image" | "word" | "slides" | "sheet"
  | "rotate" | "numbers" | "watermark" | "crop" | "edit" | "form"
  | "unlock" | "lock" | "sign" | "compare";
export type PdfTool = { slug: string; title: string; blurb: string; icon: PdfToolIcon; color: string; live: boolean };
/** Tools that upload the file to our API (qpdf / LibreOffice); every other tool runs in the browser. */
export const SERVER_PDF_TOOLS = new Set(["repair", "protect", "unlock", "word-to-pdf", "excel-to-pdf"]);
export const runsOnServer = (slug: string) => SERVER_PDF_TOOLS.has(slug);
export type PdfToolGroup = { id: string; title: string; blurb: string; tools: PdfTool[] };

const RED = "#e5484d";
const GREEN = "#30a46c";
const AMBER = "#f5a524";
const WORD = "#2f6fdf";
const EXCEL = "#1f9d55";
const PPT = "#e8663d";
const PURPLE = "#8e4ec6";
const BLUE = "#0091ff";

export const PDF_TOOL_GROUPS: PdfToolGroup[] = [
  {
    id: "organize",
    title: "Organize PDF",
    blurb: "Combine files, pull pages apart, sort them.",
    tools: [
      { slug: "merge", title: "Merge PDF", blurb: "Combine PDFs in the order you want.", icon: "merge", color: RED, live: true },
      { slug: "split", title: "Split PDF", blurb: "Separate pages or ranges into new PDFs.", icon: "split", color: RED, live: true },
      { slug: "remove-pages", title: "Remove pages", blurb: "Delete the pages you don't need.", icon: "remove", color: RED, live: true },
      { slug: "extract-pages", title: "Extract pages", blurb: "Pick pages and save them as a new PDF.", icon: "extract", color: RED, live: true },
      { slug: "organize", title: "Organize PDF", blurb: "Sort, rotate, add and delete pages.", icon: "organize", color: RED, live: true },
      { slug: "scan", title: "Scan to PDF", blurb: "Turn phone photos of paper into a PDF.", icon: "scan", color: RED, live: true },
    ],
  },
  {
    id: "optimize",
    title: "Optimize PDF",
    blurb: "Fix damaged files.",
    tools: [{ slug: "repair", title: "Repair PDF", blurb: "Recover data from a damaged PDF.", icon: "repair", color: GREEN, live: true }],
  },
  {
    id: "convert-to",
    title: "Convert to PDF",
    blurb: "Images and documents in, a clean PDF out.",
    tools: [
      { slug: "jpg-to-pdf", title: "JPG to PDF", blurb: "Turn images into one PDF.", icon: "image", color: AMBER, live: true },
      { slug: "word-to-pdf", title: "Word to PDF", blurb: "DOC and DOCX to PDF.", icon: "word", color: WORD, live: true },
      { slug: "excel-to-pdf", title: "Excel to PDF", blurb: "XLS and XLSX sheets to PDF.", icon: "sheet", color: EXCEL, live: true },
    ],
  },
  {
    id: "convert-from",
    title: "Convert from PDF",
    blurb: "Get your content back out.",
    tools: [
      { slug: "pdf-to-jpg", title: "PDF to JPG", blurb: "Every page as a JPG image.", icon: "image", color: AMBER, live: true },
      { slug: "pdf-to-word", title: "PDF to Word", blurb: "Editable DOCX from a PDF.", icon: "word", color: WORD, live: true },
      { slug: "pdf-to-powerpoint", title: "PDF to PowerPoint", blurb: "PPTX slides from a PDF.", icon: "slides", color: PPT, live: true },
      { slug: "pdf-to-excel", title: "PDF to Excel", blurb: "Tables into a spreadsheet.", icon: "sheet", color: EXCEL, live: true },
    ],
  },
  {
    id: "edit",
    title: "Edit PDF",
    blurb: "Fix pages, add marks, fill forms.",
    tools: [
      { slug: "rotate", title: "Rotate PDF", blurb: "Turn pages the right way up.", icon: "rotate", color: PURPLE, live: true },
      { slug: "page-numbers", title: "Add page numbers", blurb: "Number pages in any position.", icon: "numbers", color: PURPLE, live: true },
      { slug: "watermark", title: "Add watermark", blurb: "Stamp text or an image on pages.", icon: "watermark", color: PURPLE, live: true },
      { slug: "crop", title: "Crop PDF", blurb: "Trim page margins.", icon: "crop", color: PURPLE, live: true },
      { slug: "pdf-editor", title: "Edit PDF", blurb: "Add text, images, shapes and notes.", icon: "edit", color: PURPLE, live: true },
      { slug: "forms", title: "PDF Forms", blurb: "Fill and create PDF forms.", icon: "form", color: PURPLE, live: true },
    ],
  },
  {
    id: "security",
    title: "PDF Security",
    blurb: "Protect, unlock, sign and compare.",
    tools: [
      { slug: "unlock", title: "Unlock PDF", blurb: "Remove a password you know.", icon: "unlock", color: BLUE, live: true },
      { slug: "protect", title: "Protect PDF", blurb: "Add a password to a PDF.", icon: "lock", color: BLUE, live: true },
      { slug: "sign", title: "Sign PDF", blurb: "Draw or type your signature.", icon: "sign", color: BLUE, live: true },
      { slug: "compare", title: "Compare PDF", blurb: "Spot the differences between two files.", icon: "compare", color: BLUE, live: true },
    ],
  },
];

/** Edit PDF (kept for the old /tools/pdf/pdf-editor links). */
export const PDF_EDITOR: PdfTool = PDF_TOOL_GROUPS[4].tools[4];

/** Every PDF tool with its group title. */
export const PDF_TOOLS: Array<PdfTool & { group: string; groupId: string }> = PDF_TOOL_GROUPS.flatMap((g) =>
  g.tools.map((t) => ({ ...t, group: g.title, groupId: g.id }))
);

export function findPdfTool(slug: string) {
  return PDF_TOOLS.find((t) => t.slug === slug);
}


/** Public marketing URL of a tool. */
export const pdfToolPageHref = (slug: string) => `/tools/pdf/${slug}`;

/**
 * Most-used tools, shown first in the header Tools menu.
 * Compress was removed from the toolkit, so it is not listed.
 */
export const POPULAR_PDF_SLUGS = [
  "merge",
  "split",
  "pdf-to-word",
  "word-to-pdf",
  "jpg-to-pdf",
  "pdf-to-jpg",
  "pdf-editor",
  "sign",
] as const;

export type PdfMenuTool = { slug: string; title: string; icon: PdfToolIcon; href: string };

function toMenuTool(t: PdfTool): PdfMenuTool {
  return { slug: t.slug, title: t.title, icon: t.icon, href: pdfToolPageHref(t.slug) };
}

export function popularPdfTools(): PdfMenuTool[] {
  return POPULAR_PDF_SLUGS.map((slug) => findPdfTool(slug)).filter((t): t is NonNullable<typeof t> => Boolean(t?.live)).map(toMenuTool);
}

export type PdfMenuGroup = { id: string; title: string; tools: PdfMenuTool[] };

/** Remaining live tools (not in Popular), still grouped by category, empty groups dropped. */
export function remainingPdfGroups(): PdfMenuGroup[] {
  const popular = new Set<string>(POPULAR_PDF_SLUGS);
  return PDF_TOOL_GROUPS.map((g) => ({
    id: g.id,
    title: g.title,
    tools: g.tools.filter((t) => t.live && !popular.has(t.slug)).map(toMenuTool),
  })).filter((g) => g.tools.length > 0);
}

/** Pack leftover groups into N columns so short groups do not leave tall empty holes. */
export function remainingPdfColumns(columnCount = 3): PdfMenuGroup[][] {
  const groups = remainingPdfGroups();
  const cols: PdfMenuGroup[][] = Array.from({ length: columnCount }, () => []);
  const heights = Array(columnCount).fill(0);
  const sorted = [...groups].sort((a, b) => b.tools.length - a.tools.length);
  for (const group of sorted) {
    const i = heights.indexOf(Math.min(...heights));
    cols[i].push(group);
    heights[i] += group.tools.length + 1;
  }
  return cols;
}

/** Slugs of tools that were dropped (old links redirect to / in next.config.ts). */
export const REMOVED_PDF_SLUGS = ["compress", "ocr", "powerpoint-to-pdf", "html-to-pdf", "pdf-to-pdfa", "redact"];

/** Dashboard URL of a tool (where it actually runs). */
export const pdfToolHref = (slug: string) => `/user/pdf-tools/${slug}`;
