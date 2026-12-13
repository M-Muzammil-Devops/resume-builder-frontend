"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { getToken } from "@/lib/api";
import { PENDING_TEMPLATE_KEY } from "@/lib/landingTemplates";
import { clearPendingRole, savePendingRole } from "@/lib/pendingRole";
import { LIB_LEVEL_LABEL } from "@/lib/resumeLibrary";
import { createResumeFromLibrary, findLibraryTemplate } from "@/lib/libraryResume";

type Fail = { kind: "missing" | "limit" | "error"; text: string };

function statusOf(err: unknown): number {
  return err && typeof err === "object" && "status" in err ? Number((err as { status: unknown }).status) : 0;
}

/**
 * /use-template?t=<dept>--<field>--<level>
 * Signed out: the pick waits (24 h, same store as the landing role picker) while the visitor registers or logs in,
 * then continueAfterAuth opens the editor with it. Signed in: create the resume now and open the editor.
 */
export function UseTemplate() {
  const router = useRouter();
  const search = useSearchParams();
  const key = search.get("t");
  const started = useRef(false);
  const [fail, setFail] = useState<Fail | null>(null);
  const tpl = findLibraryTemplate(key);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!tpl || !key) {
      queueMicrotask(() => setFail({ kind: "missing", text: "We couldn't find that template. Pick one from the library." }));
      return;
    }
    const role = /junior|senior|lead|manager|director|head|chief|vp|vice/i.test(tpl.title) ? tpl.title : `${tpl.title} (${LIB_LEVEL_LABEL[tpl.level]})`;
    savePendingRole({ key, role, level: tpl.level, source: "library" });
    try {
      sessionStorage.removeItem(PENDING_TEMPLATE_KEY);
    } catch {
      /* ignore */
    }
    if (!getToken()) {
      router.replace(`/register?next=library&lib=${encodeURIComponent(key)}`);
      return;
    }
    createResumeFromLibrary(key)
      .then((resume) => {
        clearPendingRole();
        router.replace(`/user/editor/${resume.id}`);
      })
      .catch((err) => {
        const status = statusOf(err);
        if (status === 401) {
          // Session ended: the pick is still saved, so log in brings the user straight back to it.
          router.replace(`/login?next=library&lib=${encodeURIComponent(key)}`);
          return;
        }
        clearPendingRole();
        setFail(
          status === 402
            ? { kind: "limit", text: "Free plan limit reached: this template wasn't added. Upgrade to Pro or delete a resume in your dashboard, then try again." }
            : { kind: "error", text: "We couldn't open this template right now. Please try again." }
        );
      });
  }, [key, tpl, router]);

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0b1020] px-5 text-center text-slate-100" data-testid="use-template">
      {!fail ? (
        <div role="status" aria-live="polite" className="flex flex-col items-center gap-3">
          <span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-500 border-t-sky-300 motion-reduce:animate-none" aria-hidden />
          <p className="text-[15px] font-semibold">Opening {tpl ? `${tpl.title} (${LIB_LEVEL_LABEL[tpl.level]})` : "your template"} in the editor…</p>
        </div>
      ) : (
        <div role="alert" className="max-w-md rounded-2xl border border-white/10 bg-white/5 p-6" data-testid="use-template-error" data-kind={fail.kind}>
          <p className="text-[15px] leading-snug">{fail.text}</p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {fail.kind === "limit" && (
              <>
                <Link href="/user/dashboard" className="rounded-lg bg-emerald-500 px-4 py-2 text-[13px] font-semibold text-white">Go to dashboard</Link>
              </>
            )}
            {fail.kind === "error" && (
              <button type="button" onClick={() => window.location.reload()} className="rounded-lg bg-sky-500 px-4 py-2 text-[13px] font-semibold text-white">Try again</button>
            )}
            <Link href="/template-library" className="rounded-lg border border-white/20 px-4 py-2 text-[13px] font-semibold">Back to templates</Link>
          </div>
        </div>
      )}
    </main>
  );
}
