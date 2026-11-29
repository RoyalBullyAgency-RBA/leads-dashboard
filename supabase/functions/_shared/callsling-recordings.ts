// Recording pages need no sign-in and answer Lovable Cloud directly, so not through the relay.

import { objectOf } from "./callsling-api.ts";

export const RECORDING_GAP_MS = 1_000;

// An edge function may run 150 s; this leaves the last recording time to finish.
export const RECORDINGS_BUDGET_MS = 80_000;

// A recording CallSling hasn't finished yet also answers 404, so a day passes before giving up.
export const GONE_AFTER_TRIES = 3;
export const GONE_AFTER_MS = 24 * 3_600_000;

export type Queued = {
  callId: string;
  recordingUrl: string;
  attempts: number;
  firstNotFoundAt: string | null;
};

export type FailureMark = { firstNotFoundAt: string | null; gone: boolean };

export type RecordingDeps = {
  claim: () => Promise<Queued | null>;
  fetch: (url: string) => Promise<Response>;
  keep: (callId: string, audio: ArrayBuffer, contentType: string) => Promise<void>;
  stored: (callId: string, file: { bytes: number; contentType: string }) => Promise<void>;
  failed: (callId: string, reason: string, mark: FailureMark) => Promise<void>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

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
      return end(
        "out-of-time",
        `Stopped at the run's time limit after ${describe(run)} The next run carries on.`,
      );
    }
    if (due > deps.now()) await deps.sleep(due - deps.now());

    let next: Queued | null;
    try {
      next = await deps.claim();
    } catch (cause) {
      return end("failed", `The recordings queue couldn't be read: ${reasonOf(cause)}`);
    }
    if (!next)
      return end(
        "done",
        run.stored > 0 || run.failed > 0 ? describe(run) : "No recording was waiting.",
      );
    lastStart = deps.now();

    const copied = await copy(next, deps);
    try {
      if ("reason" in copied) {
        await deps.failed(next.callId, copied.reason, markOf(next, copied.notFound, deps.now()));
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

function markOf(queued: Queued, notFound: boolean, now: number): FailureMark {
  if (!notFound) return { firstNotFoundAt: null, gone: false };
  const firstNotFoundAt = queued.firstNotFoundAt ?? new Date(now).toISOString();
  const gone =
    queued.attempts >= GONE_AFTER_TRIES && now - Date.parse(firstNotFoundAt) >= GONE_AFTER_MS;
  return { firstNotFoundAt, gone };
}

type Failure = { reason: string; notFound: boolean };

async function copy(
  { callId, recordingUrl }: Queued,
  deps: RecordingDeps,
): Promise<{ bytes: number; contentType: string } | Failure> {
  const page = await get(recordingUrl, "recording page", deps);
  if ("reason" in page) return page;

  let audio = page;
  if (!isAudio(page.contentType)) {
    const source = audioSourceOf(new TextDecoder().decode(page.body), recordingUrl);
    if (source === null) return failure("CallSling's recording page has no audio player.");
    const file = await get(source, "audio file", deps);
    if ("reason" in file) return file;
    if (/^text\/html\b/i.test(file.contentType)) {
      return failure(`CallSling's audio file is a web page (${file.contentType}), not audio.`);
    }
    audio = file;
  }
  if (audio.body.byteLength === 0) return failure("CallSling's audio file is empty.");

  try {
    await deps.keep(callId, audio.body, audio.contentType);
  } catch (cause) {
    return failure(`Couldn't keep it in the app's storage: ${reasonOf(cause)}`);
  }
  return { bytes: audio.body.byteLength, contentType: audio.contentType };
}

function failure(reason: string, notFound = false): Failure {
  return { reason, notFound };
}

async function get(
  url: string,
  what: string,
  deps: RecordingDeps,
): Promise<{ body: ArrayBuffer; contentType: string } | Failure> {
  try {
    const response = await deps.fetch(url);
    if (!response.ok) {
      await response.body?.cancel();
      return failure(
        `CallSling's ${what} answered HTTP ${String(response.status)}.`,
        response.status === 404,
      );
    }
    const contentType = response.headers.get("content-type") ?? "audio/wav";
    return { body: await response.arrayBuffer(), contentType };
  } catch (cause) {
    return failure(`Couldn't reach CallSling: ${reasonOf(cause)}`);
  }
}

function isAudio(contentType: string): boolean {
  return /^audio\//i.test(contentType);
}

// CallSling's pages carry a commented-out player whose address answers 404.
export function audioSourceOf(html: string, pageUrl: string): string | null {
  const live = html.replace(/<!--[\s\S]*?(-->|$)/g, "");
  for (const tag of [/<source\b[^>]*>/gi, /<audio\b[^>]*>/gi]) {
    for (const [element] of live.matchAll(tag)) {
      const src = /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(element);
      const address = src?.[1] ?? src?.[2] ?? src?.[3];
      if (address === undefined || address === "") continue;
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
  const n = (count: number, one: string) => `${String(count)} ${one}${count === 1 ? "" : "s"}`;
  return `Kept ${n(stored, "recording")}; ${String(failed)} couldn't be copied and will be tried again.`;
}

export type RecordingsRequestDeps = RecordingDeps & {
  redeem: (ticket: string) => Promise<boolean>;
  recordHealth: () => Promise<void>;
};

// The address is public, so the one-time ticket is its credential.
export async function handleRecordingsRequest(
  request: Request,
  deps: RecordingsRequestDeps,
): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "Only POST is accepted" });
  const sent: unknown = await request.json().catch(() => null);
  const ticket = objectOf(sent)?.["ticket"];
  if (typeof ticket !== "string" || ticket === "" || !(await deps.redeem(ticket))) {
    return json(401, { error: "Only the recordings timer may start it" });
  }
  const run = await runRecordings(deps);
  // Health is a report on the run: failing to record it doesn't fail the run.
  try {
    await deps.recordHealth();
  } catch (cause) {
    console.error("Could not record Health", cause);
  }
  return json(200, run);
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function reasonOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (
    typeof cause === "object" &&
    cause !== null &&
    !Array.isArray(cause) &&
    "message" in cause &&
    typeof cause.message === "string"
  ) {
    return cause.message;
  }
  return String(cause);
}
