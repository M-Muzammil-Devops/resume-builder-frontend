"use client";

import type { OpArgs, OpName, OpReturn, WorkerRequest, WorkerResponse } from "./protocol";

/** Error from a PDF operation, with a short code (ENCRYPTED, BAD_PDF, RANGE, ...). */
export class PdfToolError extends Error {
  code: string;
  constructor(code: string, message: string) {
    super(message);
    this.code = code;
  }
}

let worker: Worker | null = null;
let workerBroken = false;
let seq = 0;
const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function getWorker(): Worker | null {
  if (workerBroken || typeof Worker === "undefined") return null;
  if (worker) return worker;
  try {
    worker = new Worker(new URL("./pdf.worker.ts", import.meta.url), { type: "module" });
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
      workerBroken = true;
      worker?.terminate();
      worker = null;
      for (const [, p] of pending) p.reject(new PdfToolError("WORKER", "RETRY_MAIN"));
      pending.clear();
    };
    return worker;
  } catch {
    workerBroken = true;
    return null;
  }
}

/** Collects the ArrayBuffers inside args so they are moved to the worker instead of copied. */
function transferables(args: unknown[]): Transferable[] {
  const out = new Set<ArrayBuffer>();
  const walk = (v: unknown, depth: number) => {
    if (!v || depth > 4) return;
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

async function runOnMain<K extends OpName>(op: K, args: OpArgs<K>): Promise<OpReturn<K>> {
  const ops = await import("./ops");
  try {
    const fn = ops[op] as unknown as (...a: unknown[]) => Promise<OpReturn<K>>;
    return await fn(...(args as unknown[]));
  } catch (err) {
    if (err instanceof ops.PdfOpError) throw new PdfToolError(err.code, err.message);
    throw new PdfToolError("FAILED", err instanceof Error ? err.message : "Something went wrong while processing the PDF.");
  }
}

/**
 * Runs one PDF operation in the worker (fallback: main thread). Input byte arrays are transferred
 * to the worker, so callers must pass copies they no longer need (see readFileBytes()).
 */
export async function runPdfOp<K extends OpName>(op: K, ...args: OpArgs<K>): Promise<OpReturn<K>> {
  const w = getWorker();
  if (!w) return runOnMain(op, args);
  const id = ++seq;
  try {
    return (await new Promise<unknown>((resolve, reject) => {
      pending.set(id, { resolve, reject });
      w.postMessage({ id, op, args } satisfies WorkerRequest, transferables(args as unknown[]));
    })) as OpReturn<K>;
  } catch (err) {
    if (err instanceof PdfToolError && err.message === "RETRY_MAIN") {
      throw new PdfToolError("WORKER", "The PDF engine restarted. Please press the button again.");
    }
    throw err;
  }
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
