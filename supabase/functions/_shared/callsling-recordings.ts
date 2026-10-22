// Recordings kept in the app (#71, spec #64): each call with a recording link waits in a queue
// (supabase/migrations/*_callsling_recordings.sql), and each run of the download step copies the
// recordings waiting into the app's storage, unchanged, under the call's ID. A recording link is a
// CallSling page wrapping the audio; it needs no sign-in and answers Lovable Cloud directly (#65,
// 2026-10-22), so this doesn't go through the relay. Plain Web APIs only, with the queue, storage,
// the web and the clock passed in, so the edge function and the tests share it.

// One recording a second, the pace the history copy's download kept without trouble (#65).
export const RECORDING_GAP_MS = 1_000;

// A run takes no recording after this long. An edge function may run 150 s (Supabase's lowest
// plan), which leaves the last recording (two requests of 30 s at most,
// callsling-recordings/index.ts) and its upload time to finish.
export const RECORDINGS_BUDGET_MS = 80_000;

// A call whose recording is waiting to be copied.
export type Queued = { callId: string; recordingUrl: string };

export type RecordingDeps = {
  // The next recording due, held for this run so no other run takes it; null when none is due.
  claim: () => Promise<Queued | null>;
  fetch: (url: string) => Promise<Response>;
  // Puts the audio in the app's storage under the call's ID.
  keep: (callId: string, audio: ArrayBuffer, contentType: string) => Promise<void>;
  stored: (callId: string, file: { bytes: number; contentType: string }) => Promise<void>;
  // Why it couldn't be copied; a later run tries again.
  failed: (callId: string, reason: string) => Promise<void>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

// done: nothing more is due. out-of-time: the run reached its time limit; the next carries on.
// failed: the queue itself couldn't be read or written.
export type RecordingsRun = {
  outcome: "done" | "out-of-time" | "failed";
  stored: number;
  failed: number;
  message: string;
};

export async function runRecordings(
  deps: RecordingDeps,
  { budgetMs = RECORDINGS_BUDGET_MS }: { budgetMs?: number } = {},
): Promise<RecordingsRun> {
  const startedAt = deps.now();
  const run = { stored: 0, failed: 0 };
  let lastStart: number | null = null;
  const end = (outcome: RecordingsRun["outcome"], message: string): RecordingsRun => ({
    outcome,
    ...run,
    message,
  });

  for (;;) {
    const due = lastStart === null ? 0 : lastStart + RECORDING_GAP_MS;
    if (Math.max(due, deps.now()) - startedAt >= budgetMs) {
      return end("out-of-time", `Stopped at the run's time limit after ${describe(run)} The next run carries on.`);
    }
    if (due > deps.now()) await deps.sleep(due - deps.now());

    let next: Queued | null;
    try {
      next = await deps.claim();
    } catch (cause) {
      return end("failed", `The recordings queue couldn't be read: ${reasonOf(cause)}`);
    }
    if (!next) return end("done", run.stored || run.failed ? describe(run) : "No recording was waiting.");
    lastStart = deps.now();

    const copied = await copy(next, deps);
    try {
      if ("reason" in copied) {
        await deps.failed(next.callId, copied.reason);
        run.failed++;
      } else {
        await deps.stored(next.callId, copied);
        run.stored++;
      }
    } catch (cause) {
      return end("failed", `The recordings queue couldn't be updated: ${reasonOf(cause)}`);
    }
  }
}

// Reads the recording page, then the audio it plays, and keeps the audio. Anything that goes wrong
// is the call's failure, with why in words Stefan can act on.
async function copy(
  { callId, recordingUrl }: Queued,
  deps: RecordingDeps,
): Promise<{ bytes: number; contentType: string } | { reason: string }> {
  const page = await get(recordingUrl, "recording page", deps);
  if ("reason" in page) return page;

  let audio = page;
  if (!isAudio(page.contentType)) {
    const source = audioSourceOf(new TextDecoder().decode(page.body), recordingUrl);
    if (!source) return { reason: "CallSling's recording page has no audio player." };
    const file = await get(source, "audio file", deps);
    if ("reason" in file) return file;
    if (/^text\/html\b/i.test(file.contentType)) {
      return { reason: `CallSling's audio file is a web page (${file.contentType}), not audio.` };
    }
    audio = file;
  }
  if (audio.body.byteLength === 0) return { reason: "CallSling's audio file is empty." };

  try {
    await deps.keep(callId, audio.body, audio.contentType);
  } catch (cause) {
    return { reason: `Couldn't keep it in the app's storage: ${reasonOf(cause)}` };
  }
  return { bytes: audio.body.byteLength, contentType: audio.contentType };
}

async function get(
  url: string,
  what: string,
  deps: RecordingDeps,
): Promise<{ body: ArrayBuffer; contentType: string } | { reason: string }> {
  try {
    const response = await deps.fetch(url);
    if (!response.ok) {
      await response.body?.cancel();
      return { reason: `CallSling's ${what} answered HTTP ${response.status}.` };
    }
    // S3 names WAV files audio/x-wav (#65); one sent without a type is kept as WAV, which all of
    // CallSling's recordings are.
    const contentType = response.headers.get("content-type") ?? "audio/wav";
    return { body: await response.arrayBuffer(), contentType };
  } catch (cause) {
    return { reason: `Couldn't reach CallSling: ${reasonOf(cause)}` };
  }
}

function isAudio(contentType: string): boolean {
  return /^audio\//i.test(contentType);
}

// The audio a recording page plays: its first <source>, or else its <audio src>, outside HTML
// comments. CallSling's pages carry a commented-out player whose `.wav` address answers 404 (#65).
export function audioSourceOf(html: string, pageUrl: string): string | null {
  const live = html.replace(/<!--[\s\S]*?(-->|$)/g, "");
  for (const tag of [/<source\b[^>]*>/gi, /<audio\b[^>]*>/gi]) {
    for (const [element] of live.matchAll(tag)) {
      const src = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(element);
      const address = src?.[1] ?? src?.[2] ?? src?.[3];
      if (!address) continue;
      try {
        const url = new URL(address.trim(), pageUrl);
        if (url.protocol === "https:" || url.protocol === "http:") return url.href;
      } catch {
        // Not an address; try the next tag.
      }
    }
  }
  return null;
}

function describe({ stored, failed }: { stored: number; failed: number }): string {
  const n = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;
  return `Kept ${n(stored, "recording")}; ${failed} couldn't be copied and will be tried again.`;
}

// The download step's side of the database and the timer.
export type RecordingsRequestDeps = RecordingDeps & {
  // Takes one of the tickets the database's timer issues with each call (*_callsling_sync.sql);
  // whether it was a real one, not yet used.
  redeem: (ticket: string) => Promise<boolean>;
};

// The timer calls this every 5 minutes with a fresh ticket, and nothing else can: the address is
// public (the gateway's JWT check is off for it), so a ticket is its credential.
export async function handleRecordingsRequest(request: Request, deps: RecordingsRequestDeps): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "Only POST is accepted" });
  const sent: unknown = await request.json().catch(() => null);
  const ticket = isObject(sent) ? sent["ticket"] : undefined;
  if (typeof ticket !== "string" || !ticket || !(await deps.redeem(ticket))) {
    return json(401, { error: "Only the recordings timer may start it" });
  }
  return json(200, await runRecordings(deps));
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

function reasonOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (isObject(cause) && typeof cause["message"] === "string") return cause["message"];
  return String(cause);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
