import { hasSampleMarks, sampleLeaves } from "@/shared";

/**
 * Phase 1 (owner decision 2026-12-04): template text is sample text until the user edits it.
 * Number of text fields that still hold their untouched sample value (exports leave these out).
 */
export function countUneditedSamples(content: unknown): number {
  if (!hasSampleMarks(content)) return 0;
  const marks = content.sampleFields;
  const hidden = new Set((content as { hiddenSectionIds?: string[] }).hiddenSectionIds ?? []);
  let n = 0;
  for (const leaf of sampleLeaves(content)) if (marks[leaf.path] === leaf.value && !hidden.has(leaf.path.split("/")[0])) n += 1;
  return n;
}

/** Plain values of the sample texts still untouched (hidden sections left out), for "Show me" on the page. */
export function uneditedSampleValues(content: unknown): string[] {
  if (!hasSampleMarks(content)) return [];
  const marks = content.sampleFields;
  const hidden = new Set((content as { hiddenSectionIds?: string[] }).hiddenSectionIds ?? []);
  const out = new Set<string>();
  for (const leaf of sampleLeaves(content)) {
    if (marks[leaf.path] !== leaf.value || hidden.has(leaf.path.split("/")[0])) continue;
    const text = String(leaf.value).replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();
    if (text) out.add(text);
  }
  return [...out];
}
