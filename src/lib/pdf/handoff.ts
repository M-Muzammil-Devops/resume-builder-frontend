/**
 * BUG-1690: "Continue with" hands the result file to the next tool, as iLovePDF does. The file stays
 * in memory only (client-side navigation keeps this module alive); a reload or a direct visit
 * starts empty. Consumed once, by the first file picker of the target tool.
 */
import type { OutFile } from "./zip";

let pending: { file: OutFile; slug: string; at: number } | null = null;

export function handOff(file: OutFile, slug: string) {
  pending = { file, slug, at: Date.now() };
}

/** The handed-off file for the tool on the current page (once), or null. */
export function takeHandOff(accept: string): File | null {
  const p = pending;
  if (!p || Date.now() - p.at > 5 * 60_000) return (pending = null);
  if (typeof window === "undefined" || !window.location.pathname.endsWith(`/${p.slug}`)) return null;
  const pdf = p.file.type === "application/pdf" || /\.pdf$/i.test(p.file.name);
  if (!pdf || !/pdf/i.test(accept)) return null;
  pending = null;
  const bytes = p.file.bytes;
  return new File([bytes.slice().buffer as ArrayBuffer], p.file.name, { type: "application/pdf" });
}

/** Label for the result button by output type (BUG-1689). */
export function outputLabel(file: { name: string; type: string }): string {
  const ext = (file.name.match(/\.([a-z0-9]+)$/i)?.[1] || "").toLowerCase();
  const byType: Record<string, string> = {
    "application/zip": "ZIP",
    "image/jpeg": "JPG",
    "image/png": "PNG",
    "application/pdf": "PDF",
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word file",
    "application/vnd.openxmlformats-officedocument.presentationml.presentation": "PowerPoint file",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "Excel file",
  };
  const byExt: Record<string, string> = { zip: "ZIP", jpg: "JPG", jpeg: "JPG", png: "PNG", pdf: "PDF", docx: "Word file", pptx: "PowerPoint file", xlsx: "Excel file", csv: "CSV" };
  return byType[file.type] || byExt[ext] || "file";
}
