import type { CSSProperties } from "react";
import s from "./SiteLogo.module.css";

type Variant = "auto" | "color" | "white" | "icon";

const FULL_W = 258;
const FULL_H = 72;

export function SiteLogo({
  variant = "auto",
  height = 34,
  priority = false,
  className,
}: {
  variant?: Variant;
  /** Display height in px (about 32–36 in headers). */
  height?: number;
  priority?: boolean;
  className?: string;
}) {
  const width = Math.round((height * FULL_W) / FULL_H);
  const loading = priority ? "eager" : "lazy";
  return (
    <span
      className={className ? `${s.wrap} ${className}` : s.wrap}
      data-variant={variant}
      style={{ "--logo-h": `${height}px` } as CSSProperties}
      role="img"
      aria-label="CVotter"
    >
      <img
        className={`${s.img} ${s.color}`}
        src="/brand/cvotter-logo.png"
        srcSet="/brand/cvotter-logo.png 258w, /brand/cvotter-logo@2x.png 517w"
        sizes={`${width}px`}
        width={width}
        height={height}
        alt=""
        decoding="async"
        loading={loading}
      />
      <img
        className={`${s.img} ${s.white}`}
        src="/brand/cvotter-logo-white.png"
        srcSet="/brand/cvotter-logo-white.png 258w, /brand/cvotter-logo-white@2x.png 517w"
        sizes={`${width}px`}
        width={width}
        height={height}
        alt=""
        decoding="async"
        loading={loading}
      />
      <img
        className={`${s.img} ${s.icon}`}
        src="/brand/cvotter-icon.png"
        srcSet="/brand/cvotter-icon.png 64w, /brand/cvotter-icon@2x.png 128w"
        sizes={`${height}px`}
        width={height}
        height={height}
        alt=""
        decoding="async"
        loading={loading}
      />
    </span>
  );
}
