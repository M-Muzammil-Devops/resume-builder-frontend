import type { CSSProperties } from "react";
import { PdfIcon } from "@/components/nav/PdfIcon";
import type { PdfTool } from "@/components/nav/tools";
import s from "./PdfNav.module.css";

/** Small coloured rounded icon of a tool (iLovePDF style). Decorative. */
export function ToolIcon({ tool, size = 30 }: { tool: Pick<PdfTool, "icon" | "color">; size?: number }) {
  return (
    <span className={s.tIco} style={{ "--c": tool.color, width: size, height: size } as CSSProperties} aria-hidden="true">
      <PdfIcon name={tool.icon} size={Math.round(size * 0.56)} />
    </span>
  );
}
