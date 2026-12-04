import { hasSampleMarks, sampleLeaves } from "@/shared";

/**
 * Phase 1 (owner decision 2026-12-04): template text is sample text until the user edits it.
 * Number of text fields that still hold their untouched sample value (exports leave these out).
 */
export function countUneditedSamples(content: unknown): number {
  if (!hasSampleMarks(content)) return 0;
  const marks = content.sampleFields;
  let n = 0;
  for (const leaf of sampleLeaves(content)) if (marks[leaf.path] === leaf.value) n += 1;
  return n;
}
