"use client";

import type { EditOpArgs, EditOpName, EditOpReturn, OpArgs, OpName, OpReturn, WorkerResponse } from "./protocol";

/** Error from a PDF operation, with a short code (ENCRYPTED, BAD_PDF, RANGE, ...). */
export class PdfToolError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

type Pending = Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>;

/**
 * A lazily started module worker with a main-thread fallback. Each PDF engine (basic ops, editor ops)
 * gets its own worker so a page only downloads the engine it uses.
 */
function engine<Ops extends Record<string, unknown>>(createWorker: () => Worker, loadMain: () => Promise<Ops & { PdfOpError: new (...a: never[]) => Error }>) {
  let worker: Worker | null = null;
  let broken = false;
  let seq = 0;
  const pending: Pending = new Map();
  const get = (): Worker | null => {
    if (broken || typeof Worker === "undefined") return null;
    if (worker) return worker;
    try {
      worker = createWorker();
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const msg = event.data;
        const p = pending.get(msg.id);
        if (!p) return;
        pending.delete(msg.id);
        if (msg.ok) p.resolve(msg.result);
        else p.reject(new PdfToolError(msg.code, msg.message));
      };
      worker.onerror = () => {
        // The worker could not start (old browser / blocked): reject in-flight calls, use the main thread next time.
        broken = true;
        worker?.terminate();
        worker = null;
        for (const [, p] of pending) p.reject(new PdfToolError("WORKER", "RETRY_MAIN"));
        pending.clear();
      };
      return worker;
    } catch {
      broken = true;
      return null;
    }
  };
  const onMain = async (op: string, args: unknown[]) => {
    const ops = await loadMain();
    try {
      const fn = (ops as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[op];
      return await fn(...args);
    } catch (err) {
      if (err instanceof ops.PdfOpError) throw new PdfToolError((err as unknown as { code: string }).code, err.message);
      throw new PdfToolError("FAILED", err instanceof Error ? err.message : "Something went wrong while processing the PDF.");
    }
  };
  return async (op: string, args: unknown[]): Promise<unknown> => {
    const w = get();
    if (!w) return onMain(op, args);
    const id = ++seq;
    try {
      return await new Promise<unknown>((resolve, reject) => {
        pending.set(id, { resolve, reject });
        w.postMessage({ id, op, args }, transferables(args));
      });
    } catch (err) {
      if (err instanceof PdfToolError && err.message === "RETRY_MAIN") {
        throw new PdfToolError("WORKER", "The PDF engine restarted. Please press the button again.");
      }
      throw err;
    }
  };
}

/** Collects the ArrayBuffers inside args so they are moved to the worker instead of copied. */
function transferables(args: unknown[]): Transferable[] {
  const out = new Set<ArrayBuffer>();
  const walk = (v: unknown, depth: number) => {
    if (!v || depth > 6) return;
    if (v instanceof Uint8Array) {
      if (v.buffer instanceof ArrayBuffer && v.byteOffset === 0 && v.byteLength === v.buffer.byteLength) out.add(v.buffer);
      return;
    }
    if (Array.isArray(v)) v.forEach((x) => walk(x, depth + 1));
    else if (typeof v === "object") Object.values(v as Record<string, unknown>).forEach((x) => walk(x, depth + 1));
  };
  walk(args, 0);
  return [...out];
}

const basic = engine(
  () => new Worker(new URL("./pdf.worker.ts", import.meta.url), { type: "module" }),
  () => import("./ops")
);
const editor = engine(
  () => new Worker(new URL("./edit/edit.worker.ts", import.meta.url), { type: "module" }),
  () => import("./edit/ops")
);

/**
 * Runs one PDF operation in the worker (fallback: main thread). Input byte arrays are transferred
 * to the worker, so callers must pass copies they no longer need (see readFileBytes()).
 */
export async function runPdfOp<K extends OpName>(op: K, ...args: OpArgs<K>): Promise<OpReturn<K>> {
  return (await basic(op, args as unknown[])) as OpReturn<K>;
}

/** Editor engine (pdf-lib + fontkit): Edit PDF, Sign, Forms, Compare report. Same transfer rules. */
export async function runEditOp<K extends EditOpName>(op: K, ...args: EditOpArgs<K>): Promise<EditOpReturn<K>> {
  return (await editor(op, args as unknown[])) as EditOpReturn<K>;
}

/** Fresh bytes of a File (safe to transfer). */
export async function readFileBytes(file: Blob): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

/** Saves bytes as a download (blob URL revoked after the click). */
export function downloadBytes(bytes: Uint8Array | Blob, name: string, type: string) {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
