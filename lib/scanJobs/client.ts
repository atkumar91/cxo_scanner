"use client";
// Browser side of a scan job (see lib/scanJobs/store.ts). The scan page registers the scan, sends a
// heartbeat while it runs, says when the tab is hidden or closed, and hands over the finished scan.
// If the page goes quiet, the server finishes the scan and the results email still goes out.
// Nothing here can break a scan: every call fails silently.
import { api } from "@/lib/base";
import type { ScanSnapshot } from "./store";
import type { BrowserAttempt } from "./browserTiming";

const BEAT_MS = 10_000;

/** Make a preview image small enough to send (a data URL, max 1280px wide, JPEG). */
async function shrink(src: string | null): Promise<string | null> {
  if (!src || !src.startsWith("data:image")) return src;
  try {
    const img = new Image();
    img.src = src;
    await img.decode();
    const w = Math.min(1280, img.naturalWidth);
    const h = Math.round((img.naturalHeight / img.naturalWidth) * w);
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    c.getContext("2d")!.drawImage(img, 0, 0, w, h);
    return c.toDataURL("image/jpeg", 0.75);
  } catch {
    return null;
  }
}

/** What the results page needs, read back from where the scan page left it. */
export async function snapshotFromStorage(): Promise<ScanSnapshot | null> {
  try {
    const ls = localStorage, ss = sessionStorage;
    const results = JSON.parse(ls.getItem("scanResults") || "[]");
    const scanUrl = ls.getItem("scanUrl") || "";
    if (!Array.isArray(results) || !results.length || !scanUrl) return null;
    const get = (k: string) => ss.getItem(k) ?? ls.getItem(k);
    return {
      results, scanUrl,
      revenue: ls.getItem("scanRevenue") || "", aov: ls.getItem("scanAov") || "", cr: ls.getItem("scanCr") || "",
      locale: ls.getItem("scanLocale") || "en",
      pageChecks: Number(ls.getItem("scanPageChecks") || 0) || undefined,
      resolvedFrom: ls.getItem("scanResolvedFrom") || undefined, resolvedHow: ls.getItem("scanResolvedHow") || undefined,
      labId: ls.getItem("scanLabId"),
      previewDesktop: await shrink(get("scanPreviewDesktop") || ss.getItem("lastScreenshot")),
      previewMobile: await shrink(get("scanPreviewMobile")),
    };
  } catch {
    return null;
  }
}

type BrowserStep = "resolve" | "capture";
export type ScanJobHandle = {
  done: () => Promise<void>;
  stop: () => void;
  fail: (reason: string, step?: BrowserStep) => Promise<void>;
  step: (step: BrowserStep) => void;
  /** timing kept on the job (answers.browserTiming), sent with done or fail: why a scan was slow */
  attempt: (a: BrowserAttempt) => void;
  mark: (key: "resolveMs" | "scanMs" | "combineMs", ms: number) => void;
  serverTimings: (t: unknown) => void;
};

export function startScanJob(input: { scanId: string; email: string; url: string }): ScanJobHandle {
  let id: string | null = null;
  let timer = 0;
  let stopped = false;
  const t0 = Date.now();
  const attempts: BrowserAttempt[] = [];
  const marks: Record<string, number> = {};
  let server: unknown;
  const timing = () => ({ source: "browser", totalMs: Date.now() - t0, ...marks, attempts, ...(server ? { server } : {}) });
  const ls = (k: string) => { try { return localStorage.getItem(k) || ""; } catch { return ""; } };
  // the previous scan's job must not stay behind if this one isn't created ("This looks wrong" uses it)
  try { localStorage.removeItem("scanJobId"); } catch { /* ignore */ }

  const beat = () => { if (id && !stopped) fetch(api(`/scan/job/${id}/beat`), { method: "POST", keepalive: true }).catch(() => {}); };
  const leave = () => { if (id && !stopped) try { navigator.sendBeacon(api(`/scan/job/${id}/leave`), "1"); } catch { /* ignore */ } };
  const onVis = () => (document.visibilityState === "hidden" ? leave() : beat());

  const ready = fetch(api("/scan/job"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...input,
      locale: ls("scanLocale") || "en",
      answers: { revenue: ls("scanRevenue"), aov: ls("scanAov"), cr: ls("scanCr") },
      origin: window.location.origin,
    }),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((d: { id?: string } | null) => {
      if (!d?.id || stopped) return;
      id = d.id;
      try { localStorage.setItem("scanJobId", id); } catch { /* ignore */ }
      timer = window.setInterval(beat, BEAT_MS);
      document.addEventListener("visibilitychange", onVis);
      window.addEventListener("pagehide", leave);
    })
    .catch(() => {});

  const stop = () => {
    stopped = true;
    window.clearInterval(timer);
    document.removeEventListener("visibilitychange", onVis);
    window.removeEventListener("pagehide", leave);
  };

  const done = async () => {
    await ready;
    if (!id) return stop();
    const jobId = id;
    stop();
    const snap = await snapshotFromStorage();
    if (!snap) return;
    await fetch(api(`/scan/job/${jobId}/done`), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...snap, timing: timing() }), keepalive: snap.previewDesktop ? false : true }).catch(() => {});
  };

  // the scan errored and the page shows "Try again": fail the job now (clear reason + alert), instead of
  // leaving it "running" — the heartbeat would keep it alive and the sweeper would only find it minutes later
  const fail = async (reason: string, step: BrowserStep = "capture") => {
    await ready;
    if (!id) return stop();
    const jobId = id;
    stop();
    await fetch(api(`/scan/job/${jobId}/fail`), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reason, step, timing: timing() }), keepalive: true }).catch(() => {});
  };

  // where the scan got to (stored on the job, shown if it gets stuck): sent once per change, with a heartbeat
  let lastStep = "";
  const step = (s: BrowserStep) => {
    if (s === lastStep) return;
    lastStep = s;
    void ready.then(() => {
      if (id && !stopped) fetch(api(`/scan/job/${id}/beat`), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ step: s }), keepalive: true }).catch(() => {});
    });
  };

  const attempt = (a: BrowserAttempt) => { if (attempts.length < 10) attempts.push({ ...a, ms: Math.round(a.ms), ...(a.error ? { error: a.error.slice(0, 200) } : {}) }); };
  const mark = (key: "resolveMs" | "scanMs" | "combineMs", ms: number) => { marks[key] = Math.round(ms); };
  const serverTimings = (t: unknown) => { if (t && typeof t === "object") server = t; };

  return { done, stop, fail, step, attempt, mark, serverTimings };
}
