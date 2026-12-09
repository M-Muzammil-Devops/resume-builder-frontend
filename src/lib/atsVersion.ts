import { isSingleColumnLayout, resolveColumns, type ResumeDocument } from "@/shared";
import { exportOrderIds } from "@/lib/readingOrder";

/** One simple column for strict portals: every section in reading order, no photo, plain header. */
export function atsVersion(doc: ResumeDocument): Pick<ResumeDocument, "content" | "design"> {
  const cols = resolveColumns(doc.content, doc.design.columnLayout);
  const twoCol = !isSingleColumnLayout(doc.layoutKey, doc.design.columnLayout, cols.right.length);
  const ids = exportOrderIds(doc.content.sections, cols, doc.design.columnLayout, twoCol);
  return {
    content: {
      ...doc.content,
      leftColumnIds: ids,
      rightColumnIds: [],
      sections: doc.content.sections.map((s) =>
        s.type === "header" ? ({ ...s, settings: { ...(s.settings || {}), photo: false } } as typeof s) : s
      ),
    },
    design: {
      ...doc.design,
      columnLayout: "single",
      headerStyle: "default",
      headerAlign: "left",
      background: "white",
      sectionHeadingStyle: "underline",
      entryLayout: doc.design.entryLayout === "date-left" ? "side-meta" : doc.design.entryLayout,
      skillsArrangement: "comma",
    },
  };
}
