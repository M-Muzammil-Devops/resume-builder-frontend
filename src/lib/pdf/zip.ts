import { zipSync } from "fflate";

export type OutFile = { name: string; bytes: Uint8Array; type: string };

/** Several outputs -> one ZIP (fflate, stored: PDFs/JPGs are already compressed). */
export function zipFiles(files: OutFile[], zipName: string): OutFile {
  const used = new Set<string>();
  const entries: Record<string, [Uint8Array, { level: 0 }]> = {};
  for (const f of files) {
    let n = f.name;
    for (let i = 2; used.has(n); i++) n = f.name.replace(/(\.[a-z]+)?$/i, `-${i}$1`);
    used.add(n);
    entries[n] = [f.bytes, { level: 0 }];
  }
  return { name: zipName, bytes: zipSync(entries), type: "application/zip" };
}

