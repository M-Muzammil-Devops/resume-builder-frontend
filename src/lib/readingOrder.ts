/**
 * BUG-1824: which column is the main one (holds Experience), so the PDF and DOCX can read the side column
 * first and then the whole main column.
 */
export function mainColumn(
  sections: { id: string; type: string }[],
  columns: { left: string[]; right: string[] },
  columnLayout: string | undefined
): "left" | "right" {
  const types = (ids: string[]) => new Set(ids.map((id) => sections.find((s) => s.id === id)?.type));
  for (const t of ["experience", "projects", "summary"]) {
    const l = types(columns.left).has(t);
    const r = types(columns.right).has(t);
    if (l !== r) return l ? "left" : "right";
  }
  return columnLayout === "wide-right" ? "right" : "left";
}
