// The 15-minute CallSling sync (#69, spec #64): each run reads the recent calls and texts through
// the relay (ADR 0001) and stores every row through the history load's path (callsling-rows.ts),
// so a row already held isn't stored again and a changed one is stored as a new version. Texts,
// busy and missed calls, which the webhook never sends, show up this way. Plain Web APIs only, with
// the relay, storage and the clock passed in, so the edge function and the tests share it.
import type { CallSlingAnswer } from "./callsling-api.ts";
import { redactKey } from "./callsling-keys.ts";
import { rowsOfPage, type ApiRow, type Endpoint } from "./callsling-rows.ts";

// CallSling's largest page (the history copy's, #65).
export const PER_PAGE = 100;

// 18 requests 0.5 s apart locked the key out for 10 minutes; 37 requests 10 s apart did not
// (2026-10-20, #24).
export const REQUEST_GAP_MS = 10_000;

// 1013 "Please try again later", then 1014 "Please try after 10 minutes" (2026-10-20, #24).
const RATE_LIMIT_CODES = [1013, 1014];
export const RATE_LIMIT_PAUSE_MS = 10 * 60_000;

// A run starts no request after this long. An edge function may run 150 s (Supabase's lowest
// plan), which leaves the last request (30 s at most, callsling-sync/index.ts) and its page's
// storing time to finish.
export const RUN_BUDGET_MS = 90_000;

// One read of an endpoint, page after page.
export type Read = { endpoint: Endpoint; body: Record<string, unknown> };

// Reads worked through in order, and how far they have got: the read and the page next due.
export type Cycle = { plannedAt: string; reads: Read[]; next: { read: number; page: number } };

// What a run leaves for the next, kept between runs (public.callsling_sync).
export type SyncState = {
  // The daily read, if a run stopped part way through it; the next run resumes it there.
  daily: Cycle | null;
  // When the last finished daily read was planned; it is due again on a later UTC day.
  dailyReadAt: string | null;
  // When the last request was made, so the next run keeps the pace too.
  lastRequestAt: string | null;
  // After a rate-limit answer, when the sync may ask again.
  pausedUntil: string | null;
};

export function emptySyncState(): SyncState {
  return { daily: null, dailyReadAt: null, lastRequestAt: null, pausedUntil: null };
}

export type SyncDeps = {
  // One request to CallSling, through the relay.
  call: (endpoint: Endpoint, body: Record<string, unknown>) => Promise<CallSlingAnswer>;
  // Stores one page's rows; how many were new.
  store: (rows: ApiRow[]) => Promise<number>;
  // Keeps the state after each page, so a run cut short resumes where it got to.
  save: (state: SyncState) => Promise<void>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

// done: every read finished. out-of-time: the run reached its time limit; the next resumes.
// waiting: still inside CallSling's rate-limit pause, so nothing was asked. rate-limited: CallSling
// paused the sync part way; it resumes after the pause. failed: a request or storing failed; the
// next run tries the same page again.
export type SyncOutcome = "done" | "out-of-time" | "waiting" | "rate-limited" | "failed";

export type SyncRun = {
  outcome: SyncOutcome;
  message: string;
  requests: number;
  rows: number;
  stored: number;
  state: SyncState;
};

// Every run, from the first page: they are short, and re-reading them is how a run catches up.
const RECENT: Read[] = [
  { endpoint: "all-calls", body: { date_range: "today" } },
  { endpoint: "all-calls", body: { date_range: "yesterday" } },
  { endpoint: "all-text", body: { date_range: "today" } },
  { endpoint: "all-text", body: { date_range: "yesterday" } },
];

// Once a day, after the recent reads: a call CallSling changes after the day after (a recording
// copied, a status corrected) is caught, and a new tracking number, company or campaign (whose time
// zone a call's `call_date` is written in, #65) becomes known. A run that stops part way leaves it
// for the next run to resume at the same page. CallSling pages newest first (#24), so a day's new
// rows push the later pages down: a resumed page repeats rows already read, and skips none.
const DAILY: Read[] = [
  { endpoint: "all-calls", body: { date_range: "last_30_days" } },
  { endpoint: "all-text", body: { date_range: "last_30_days" } },
  { endpoint: "tracking-numbers", body: {} },
  { endpoint: "all-companies", body: {} },
  { endpoint: "all-campaigns", body: {} },
];

const cycleOf = (reads: Read[], now: number): Cycle => ({
  plannedAt: new Date(now).toISOString(),
  reads,
  next: { read: 0, page: 1 },
});

export async function runSync(
  start: SyncState,
  deps: SyncDeps,
  { budgetMs = RUN_BUDGET_MS }: { budgetMs?: number } = {},
): Promise<SyncRun> {
  const startedAt = deps.now();
  const state = structuredClone(start);
  const run = { requests: 0, rows: 0, stored: 0 };
  const end = (outcome: SyncOutcome, message: string): SyncRun => ({ outcome, message, ...run, state });

  if (state.pausedUntil && Date.parse(state.pausedUntil) > deps.now()) {
    return end("waiting", `CallSling's rate limit: waiting until ${state.pausedUntil} to resume.`);
  }
  state.pausedUntil = null;

  // Works through a cycle's reads page by page; why it stopped, if it didn't finish.
  async function work(cycle: Cycle): Promise<SyncRun | null> {
    for (let read = cycle.reads[cycle.next.read]; read; read = cycle.reads[cycle.next.read]) {
      const page = cycle.next.page;
      const due = state.lastRequestAt ? Date.parse(state.lastRequestAt) + REQUEST_GAP_MS : 0;
      if (Math.max(due, deps.now()) - startedAt >= budgetMs) {
        return end("out-of-time", `Stopped at the run's time limit after ${describeRun(run)} The next run resumes there.`);
      }
      if (due > deps.now()) await deps.sleep(due - deps.now());
      state.lastRequestAt = new Date(deps.now()).toISOString();
      const answer = await deps.call(read.endpoint, { ...read.body, page, per_page: PER_PAGE });
      run.requests++;
      const readAt = new Date(deps.now()).toISOString();

      if (answer.kind !== "answered") {
        await deps.save(state);
        return end("failed", ourSideOf(answer));
      }
      const parsed = parse(answer.body);
      const limited = rateLimitIn(parsed);
      if (limited) {
        state.pausedUntil = new Date(deps.now() + RATE_LIMIT_PAUSE_MS).toISOString();
        await deps.save(state);
        return end("rate-limited", `CallSling's rate limit: ${limited} The sync resumes after ${state.pausedUntil}.`);
      }
      const where = [read.endpoint, read.body["date_range"], "page", page].filter(Boolean).join(" ");
      const rows = rowsOfPage({ endpoint: read.endpoint, body: answer.body, readAt, feed: "sync" });
      if ("problem" in rows) {
        await deps.save(state);
        const said = messageIn(parsed);
        return end("failed", `CallSling answered ${answer.status}${said ? `: ${said}` : `, but ${where} ${rows.problem}`}`);
      }
      run.rows += rows.rows.length;
      try {
        if (rows.rows.length) run.stored += await deps.store(rows.rows);
      } catch (cause) {
        await deps.save(state);
        return end("failed", `${where} wasn't stored: ${reasonOf(cause)}`);
      }
      const more = page < totalPages(parsed) && rows.rows.length > 0;
      cycle.next = more ? { read: cycle.next.read, page: page + 1 } : { read: cycle.next.read + 1, page: 1 };
      await deps.save(state);
    }
    return null;
  }

  // Today and yesterday first, every run, so a daily read that keeps failing never holds them up.
  const recent = await work(cycleOf(RECENT, deps.now()));
  if (recent) return recent;

  const due = !state.dailyReadAt || state.dailyReadAt.slice(0, 10) < new Date(deps.now()).toISOString().slice(0, 10);
  if (!state.daily && due) state.daily = cycleOf(DAILY, deps.now());
  if (state.daily) {
    const daily = await work(state.daily);
    if (daily) return daily;
    state.dailyReadAt = state.daily.plannedAt;
    state.daily = null;
    await deps.save(state);
  }
  return end("done", `Read ${describeRun(run)}`);
}

function describeRun({ requests, rows, stored }: { requests: number; rows: number; stored: number }): string {
  return `${requests} ${requests === 1 ? "page" : "pages"}: ${rows} rows, ${stored} new or changed.`;
}

// What the CallSling page shows of the last run (public.callsling_sync).
export type SyncResult = Omit<SyncRun, "state"> & { startedAt: string };

// The sync function's side of the database and secrets.
export type SyncRequestDeps = Omit<SyncDeps, "call"> & {
  // Takes one of the tickets the database's timer issues with each call (*_callsling_sync.sql);
  // whether it was a real one, not yet used.
  redeem: (ticket: string) => Promise<boolean>;
  // The kept state, held for this run; null while another run holds it.
  claim: () => Promise<SyncState | null>;
  // The relay call, with the secrets it carries, so none of them is ever recorded; or why there's
  // no relay to call.
  relay: () => { call: SyncDeps["call"]; secrets: string[] } | { missing: string };
  // Keeps the state and the run's result, and lets the next run hold the state.
  finish: (state: SyncState, result: SyncResult) => Promise<void>;
};

// The timer calls this every 15 minutes with a fresh ticket, and nothing else can: the address is
// public (the gateway's JWT check is off for it), so a ticket is its credential.
export async function handleSyncRequest(request: Request, deps: SyncRequestDeps): Promise<Response> {
  if (request.method !== "POST") return json(405, { error: "Only POST is accepted" });
  const sent: unknown = await request.json().catch(() => null);
  const ticket = isObject(sent) ? sent["ticket"] : undefined;
  if (typeof ticket !== "string" || !ticket || !(await deps.redeem(ticket))) {
    return json(401, { error: "Only the sync's timer may start it" });
  }

  const state = await deps.claim();
  if (!state) return json(409, { error: "A sync run is already going" });
  const startedAt = new Date(deps.now()).toISOString();

  const relay = deps.relay();
  let run: SyncRun;
  let secrets: string[] = [];
  if ("missing" in relay) {
    run = { outcome: "failed", message: relay.missing, requests: 0, rows: 0, stored: 0, state };
  } else {
    secrets = relay.secrets;
    // What was last kept, so a run that breaks off doesn't undo its progress.
    let saved = state;
    const save = async (next: SyncState) => {
      await deps.save(next);
      saved = structuredClone(next);
    };
    try {
      run = await runSync(state, { ...deps, save, call: relay.call });
    } catch (cause) {
      run = { outcome: "failed", message: reasonOf(cause), requests: 0, rows: 0, stored: 0, state: saved };
    }
  }
  const { state: left, ...rest } = run;
  const result = { ...rest, message: secrets.reduce((text, secret) => redactKey(text, secret), rest.message), startedAt };
  await deps.finish(left, result);
  return json(200, result);
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

// A failure on our side of the relay starts "Our server", so it isn't put down to CallSling.
function ourSideOf(answer: Exclude<CallSlingAnswer, { kind: "answered" }>): string {
  switch (answer.kind) {
    case "refused":
      return `Our server's relay refused the app (HTTP ${answer.status}): ${answer.reason}`;
    case "unreachable":
      return `Our server couldn't reach CallSling: ${answer.reason}`;
    case "no-relay":
      return answer.reason;
  }
}

// CallSling's answer as JSON, a byte-order mark allowed as rowsOfPage allows it; null if it isn't.
function parse(body: string): unknown {
  try {
    return JSON.parse(body.charCodeAt(0) === 0xfeff ? body.slice(1) : body);
  } catch {
    return null;
  }
}

// CallSling's own message, as `message`, `error`, or `error.message`.
function messageIn(parsed: unknown): string | null {
  if (!isObject(parsed)) return null;
  const error = parsed["error"];
  for (const said of [parsed["message"], error, isObject(error) ? error["message"] : null]) {
    if (typeof said === "string" && said.trim()) return said;
  }
  return null;
}

function reasonOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (isObject(cause) && typeof cause["message"] === "string") return cause["message"];
  return String(cause);
}

// CallSling's rate-limit codes (2026-10-20, #24), under `error` or at the top of its answer; its
// message if it is one.
function rateLimitIn(parsed: unknown): string | null {
  if (!isObject(parsed)) return null;
  const said = isObject(parsed["error"]) ? parsed["error"] : parsed;
  if (!RATE_LIMIT_CODES.includes(Number(said["code"]))) return null;
  return typeof said["message"] === "string" ? said["message"] : `code ${String(said["code"])}.`;
}

function totalPages(parsed: unknown): number {
  const data = isObject(parsed) ? parsed["data"] : null;
  const pages = isObject(data) ? data["total_pages"] : null;
  return typeof pages === "number" ? pages : 1;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
