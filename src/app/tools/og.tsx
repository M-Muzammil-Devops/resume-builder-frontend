import { ImageResponse } from "next/og";

/** BUG-1635: shared social card for /tools and every /tools/pdf/* page (no external fonts or images). */
export const OG_SIZE = { width: 1200, height: 630 };

export function ogCard(title: string, sub: string) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 80px",
          background: "linear-gradient(135deg, #0b1220 0%, #1e1b4b 60%, #4c1d95 100%)",
          color: "#fff",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", fontSize: 34, fontWeight: 700, opacity: 0.9 }}>
          <div style={{ width: 44, height: 44, borderRadius: 12, background: "#e5322d", marginRight: 18, display: "flex" }} />
          ResumeBuilder · PDF tools
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 76, fontWeight: 800, lineHeight: 1.08, letterSpacing: -1 }}>{title}</div>
          <div style={{ fontSize: 32, marginTop: 24, opacity: 0.8, lineHeight: 1.35 }}>{sub.length > 140 ? `${sub.slice(0, 137)}…` : sub}</div>
        </div>
      </div>
    ),
    OG_SIZE
  );
}
