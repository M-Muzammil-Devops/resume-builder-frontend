"use client";

import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { formatBytes } from "@/lib/pdf/limits";
import { cx } from "@/components/dashboard/format";
import w from "@/components/dashboard/Workspace.module.css";

type Item = { id: string; tool: string; title: string; files: number; bytes: number; at: string };

/**
 * Recent PDF tasks (what and when). We keep NO files and no file names, so this is a record of use, not a download list.
 * Hidden when there is nothing yet or the request fails.
 */
export function PdfHistory() {
  const [items, setItems] = useState<Item[] | null>(null);
  useEffect(() => {
    let alive = true;
    apiFetch<{ items: Item[] }>("/pdf-tools/history", { cache: "no-store" })
      .then((r) => alive && setItems(r.items))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, []);
  if (!items || items.length === 0) return null;
  return (
    <section className={cx(w.panel)} aria-labelledby="pdf-history-title" data-testid="pdf-history">
      <h2 id="pdf-history-title">
        <History size={16} aria-hidden="true" /> Recent PDF tasks
      </h2>
      <p>Your files are never stored, so there is nothing to download again. This list only shows what you did and when.</p>
      <ul role="list" style={{ listStyle: "none", margin: "10px 0 0", padding: 0, display: "grid", gap: 6 }}>
        {items.map((i) => (
          <li key={i.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <b>{i.title}</b>
            <span>
              {i.files > 1 ? `${i.files} files · ` : ""}
              {formatBytes(i.bytes)} · {new Date(i.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
