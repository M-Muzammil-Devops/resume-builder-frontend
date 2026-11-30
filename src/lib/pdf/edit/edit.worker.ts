/// <reference lib="webworker" />
/**
 * PDF editor Web Worker (Edit, Sign, Forms, Compare): runs pdf-lib + fontkit operations off the main thread so the page stays smooth.
 * Loaded only by PDF tool pages (client.ts). Result bytes are transferred, not copied.
 */
import * as ops from "./ops";
import type { WorkerRequest, WorkerResponse } from "../protocol";

const scope = self as unknown as DedicatedWorkerGlobalScope;

scope.onmessage = async (event: MessageEvent<WorkerRequest>) => {
  const { id, op, args } = event.data;
  try {
    const fn = (ops as unknown as Record<string, (...a: unknown[]) => Promise<unknown>>)[op];
    if (typeof fn !== "function") throw new ops.PdfOpError("UNKNOWN", "Unknown PDF operation.");
    const result = await fn(...args);
    const transfer: Transferable[] = [];
    const file = (result as { file?: { bytes?: Uint8Array } })?.file;
    if (file?.bytes?.buffer) transfer.push(file.bytes.buffer as ArrayBuffer);
    scope.postMessage({ id, ok: true, result } satisfies WorkerResponse, transfer);
  } catch (err) {
    const code = err instanceof ops.PdfOpError ? err.code : "FAILED";
    const message = err instanceof Error && err.message ? err.message : "Something went wrong while processing the PDF.";
    scope.postMessage({ id, ok: false, code, message } satisfies WorkerResponse);
  }
};
