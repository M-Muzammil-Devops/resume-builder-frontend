"use client";

import { clearPdfLimitsCache } from "@/lib/pdf/limits";
import { refreshToolStatus } from "@/components/pdf/toolStatus";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RotateCcw, Save } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { AdminAccess } from "./types";
import { cx } from "./format";
import s from "./AdminV2.module.css";

type Lim = { maxMb: number; maxFiles: number; perHour: number };
type ToolSet = { enabled: boolean; free: Lim; pro: Lim };
type Def = { id: string; title: string; kind: "browser" | "server"; multi: boolean; live: boolean };
type Resp = { settings: { tools: Record<string, ToolSet>; features?: { editTextProOnly: boolean } }; catalog: Def[]; usage24h: Record<string, number> };

const BOUNDS: Record<keyof Lim, [number, number]> = { maxMb: [1, 500], maxFiles: [1, 500], perHour: [0, 10000] };
/** BUG-1753 (owner): Pro takes at most 20 files per task (the server refuses more). */
const PRO_MAX_FILES = 20;

/**
 * Admin Settings > PDF Tools: per tool on/off and Free / Pro limits (MB per file, files per task,
 * tasks per hour; 0 = unlimited). Enforced by POST /pdf-tools/usage before every task.
 */
/** BUG-1754: the newest save response in this tab (kept outside the card so a re-mount sees it too). */
let lastSave: { at: number; resp: Resp } | null = null;

export function PdfToolLimitsCard({ access }: { access: AdminAccess | null }) {
  const [data, setData] = useState<Resp | null>(null);
  const [form, setForm] = useState<Record<string, ToolSet> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const canEdit = Boolean(access?.canSystem);

  const load = useCallback(async () => {
    try {
      // BUG-1754: always the saved state (never a cached GET). A GET that started before the latest save
      // (a slow request, or the card mounted again right after a save) must not bring back the old state.
      const started = Date.now();
      const got = await apiFetch<Resp>("/admin/settings/pdf-tools", { cache: "no-store" });
      const r = lastSave && lastSave.at >= started ? lastSave.resp : got;
      setData(r);
      setForm(r.settings.tools);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load PDF tool limits");
    }
  }, []);
  useEffect(() => {
    const t = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(t);
  }, [load]);

  const dirty = useMemo(() => Boolean(form && data && JSON.stringify(form) !== JSON.stringify(data.settings.tools)), [form, data]);
  const problem = useMemo(() => {
    if (!form || !data) return null;
    for (const d of data.catalog) {
      const t = form[d.id];
      for (const plan of ["free", "pro"] as const)
        for (const k of Object.keys(BOUNDS) as Array<keyof Lim>) {
          const v = t[plan][k];
          const [a, b0] = BOUNDS[k];
          const b = plan === "pro" && k === "maxFiles" ? PRO_MAX_FILES : b0;
          if (!Number.isInteger(v) || v < a || v > b) return `${d.title}: ${plan} ${k === "maxMb" ? "MB" : k === "maxFiles" ? "files" : "per hour"} must be ${a}–${b}.`;
        }
    }
    return null;
  }, [form, data]);

  const set = (id: string, plan: "free" | "pro", k: keyof Lim, v: number) =>
    setForm((f) => (f ? { ...f, [id]: { ...f[id], [plan]: { ...f[id][plan], [k]: v } } } : f));
  const toggle = (id: string) => setForm((f) => (f ? { ...f, [id]: { ...f[id], enabled: !f[id].enabled } } : f));

  /** BUG-1601: Edit PDF > Edit Text for Pro only (saved at once; default off = Free under the Edit PDF limits). */
  async function setEditTextProOnly(on: boolean) {
    setBusy(true);
    setMsg(null);
    try {
      const r = await apiFetch<Resp>("/admin/settings/pdf-tools", { method: "PUT", body: JSON.stringify({ features: { editTextProOnly: on } }) });
      lastSave = { at: Date.now(), resp: r };
      // BUG-1754: the save response is the saved state; unsaved edits in the table stay as they are
      setData(r);
      setForm((f) => (f && data && JSON.stringify(f) !== JSON.stringify(data.settings.tools) ? f : r.settings.tools));
      afterSave();
      setMsg(on ? "Edit Text is now Pro only." : "Edit Text is now available on Free.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  /** BUG-1754: cached plan limits / tool states in this tab are stale after a save. */
  function afterSave() {
    clearPdfLimitsCache();
    void refreshToolStatus(true);
  }

  async function save() {
    if (!form) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await apiFetch<Resp>("/admin/settings/pdf-tools", { method: "PUT", body: JSON.stringify({ tools: form }) });
      lastSave = { at: Date.now(), resp: r };
      // BUG-1754: show what the server saved (from its response), and drop every cached copy
      setData(r);
      setForm(r.settings.tools);
      afterSave();
      setMsg("PDF tool limits saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save");
    } finally {
      setBusy(false);
    }
  }

  const num = (id: string, plan: "free" | "pro", k: keyof Lim, disabled: boolean) => (
    <input
      className={s.input}
      style={{ width: 74, height: 34 }}
      type="number"
      inputMode="numeric"
      min={BOUNDS[k][0]}
      max={plan === "pro" && k === "maxFiles" ? PRO_MAX_FILES : BOUNDS[k][1]}
      value={form?.[id]?.[plan][k] ?? 0}
      disabled={disabled}
      aria-label={`${id} ${plan} ${k}`}
      onChange={(e) => set(id, plan, k, Math.floor(Number(e.target.value)))}
    />
  );

  return (
    <section className={cx(s.card, s.pad)} style={{ marginTop: 18 }} data-testid="pdf-limits-card">
      <div className={s.ttl}>
        <div>
          <h3>PDF Tools limits</h3>
          <small>Per tool · MB per file · files per task · tasks per hour (0 = unlimited) · Admins have no limits</small>
        </div>
      </div>
      {error && <div className={s.error} role="alert">{error}</div>}
      {!form || !data ? (
        <div className={s.skel}>Loading…</div>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table className={s.table}>
            <thead>
              <tr>
                <th>Tool</th>
                <th>On</th>
                <th>Free MB</th>
                <th>Free files</th>
                <th>Free /hour</th>
                <th>Pro MB</th>
                <th>Pro files</th>
                <th>Pro /hour</th>
                <th>24h tasks</th>
              </tr>
            </thead>
            <tbody>
              {data.catalog.map((d) => {
                const off = !canEdit || busy;
                return (
                  <tr key={d.id}>
                    <td>
                      <b>{d.title}</b>{" "}
                      <span className={cx(s.pill, d.live ? s.pG : s.pN)}>{d.live ? "Live" : "Soon"}</span>{d.kind === "server" && <span className={cx(s.pill, s.pN)} title="Runs on the server (qpdf / LibreOffice)">Server</span>}
                    </td>
                    <td>
                      <button type="button" role="switch" aria-checked={form[d.id].enabled} aria-label={d.title} title={`${d.title}: ${form[d.id].enabled ? "on" : "off"}`} disabled={off} className={cx(s.switch, form[d.id].enabled && s.switchOn)} onClick={() => toggle(d.id)} />
                    </td>
                    <td>{num(d.id, "free", "maxMb", off)}</td>
                    <td>{d.multi ? num(d.id, "free", "maxFiles", off) : "1"}</td>
                    <td>{num(d.id, "free", "perHour", off)}</td>
                    <td>{num(d.id, "pro", "maxMb", off)}</td>
                    <td>{d.multi ? num(d.id, "pro", "maxFiles", off) : "1"}</td>
                    <td>{num(d.id, "pro", "perHour", off)}</td>
                    <td>{data.usage24h[d.id] ?? 0}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {data && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 14 }} data-testid="edit-text-pro-only">
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(data.settings.features?.editTextProOnly)}
            aria-label="Edit Text (change existing PDF text) for Pro only"
            disabled={!canEdit || busy}
            className={cx(s.switch, data.settings.features?.editTextProOnly && s.switchOn)}
            onClick={() => void setEditTextProOnly(!data.settings.features?.editTextProOnly)}
          />
          <span>
            <b>Edit Text is Pro only</b> (Edit PDF): when off, Free users can change existing PDF text under the normal Edit PDF limits. Edit Text runs in the
            user&apos;s browser, so this is a soft gate: the app and the server&apos;s usage check enforce it, but a modified
            browser could still edit text locally.
          </span>
        </div>
      )}
      {canEdit && form && (
        <div className={s.saveBar} style={{ position: "static", marginTop: 14 }}>
          <span role={problem ? "alert" : "status"} className={problem ? s.dn : undefined}>{problem || msg || (dirty ? "You have unsaved changes." : "All changes saved.")}</span>
          <button type="button" className={s.btn} disabled={!dirty || busy} onClick={() => data && setForm(data.settings.tools)}>
            <RotateCcw size={14} aria-hidden="true" /> Reset
          </button>
          <button type="button" className={cx(s.btn, s.primary)} disabled={!dirty || busy || Boolean(problem)} onClick={() => void save()}>
            <Save size={14} aria-hidden="true" /> {busy ? "Saving…" : "Save PDF limits"}
          </button>
        </div>
      )}
    </section>
  );
}
