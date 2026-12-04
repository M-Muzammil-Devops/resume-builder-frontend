"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";

const RoleEditor = dynamic(() => import("./RoleEditor"), { ssr: false });

/** Loads the role picker (and the 263-template list) only when the visitor scrolls near it. */
export function RoleEditorLazy() {
  const ref = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setNear(true); return; }
    const io = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setNear(true); io.disconnect(); } }, { rootMargin: "700px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return near ? <RoleEditor /> : <div ref={ref} id="find-your-role" aria-hidden="true" style={{ minHeight: 820 }} />;
}
