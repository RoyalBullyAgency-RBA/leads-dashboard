// The 15-minute CallSling sync (#69, spec #64): each run reads the recent calls and texts through
// the relay (ADR 0001) and stores every row through the history load's path (callsling-rows.ts),
// so a row already held isn't stored again and a changed one is stored as a new version. Texts,
// busy and missed calls, which the webhook never sends, show up this way. Plain Web APIs only, with
// the relay, storage and the clock passed in, so the edge function and the tests share it.
import type { CallSlingAnswer } from "./callsling-api.ts";
import {
  RATE_LIMIT_CODES,
  chainResults,
  codeIn,
  messageIn,
  parse,
  signatureKeyResult,
  type ChainLink,
  type HealthResult,
} from "./callsling-health.ts";
import { redactKey } from "./callsling-keys.ts";
import { rowsOfPage, type ApiRow, type Endpoint } from "./callsling-rows.ts";

// CallSling's largest page (the history copy's, #65).
export const PER_PAGE = 100;

// 18 requests 0.5 s apart locked the key out for 10 minutes; 37 requests 10 s apart did not
// (2026-10-20, #24).
export const REQUEST_GAP_MS = 10_000;

export const RATE_LIMIT_PAUSE_MS = 10 * 60_000;

// A run starts no request after this long. An edge function may run 150 s (Supabase's lowest
// plan), which leaves the last request (30 s at most, callsling-sync/index.ts) and its page's
// storing time to finish.
export const RUN_BUDGET_MS = 90_000;

// Counted from when the function is called. Storing a page or the run's progress waits for the
// database this long at most, and keeping the run's result and Health's rows this long, so a run
// the database holds up still ends inside the 150 s and says why (#156).
export const STORE_DEADLINE_MS = 135_000;
export const FINISH_DEADLINE_MS = 145_000;

// One read of an endpoint, page after page.
export type Read = { endpoint: Endpoint; body: Record<string, unknown> };

// Reads worked through in order, and how far they have got: the read and the page next due.
export type Cycle = { plannedAt: string; reads: Read[]; next: { read: number; page: number } };

// What a run leaves for the next, kept between runs (public.callsling_sync).
export type SyncState = {
  // Today's and yesterday's reads, if a run stopped part way through them; the next run resumes
  // them there.
  recent: Cycle | null;
  // The daily read, if a run stopped part way through it; the next run resumes it there.
  daily: Cycle | null;
  // The last run ran out of time before the daily read had a page, so the next run starts with it.
  dailyFirst: boolean;
  // When the last finished daily read was planned; it is due again on a later UTC day.
  dailyReadAt: string | null;
  // When the last request was made, so the next run keeps the pace too.
  lastRequestAt: string | null;
  // After a rate-limit answer, when the sync may ask again.
  pausedUntil: string | null;
};

export function emptySyncState(): SyncState {
  return { recent: null, daily: null, dailyFirst: false, dailyReadAt: null, lastRequestAt: null, pausedUntil: null };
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
  // The run's last answer, which tells Health how far the chain got (#98); null if it sent nothing.
  lastAnswer: CallSlingAnswer | null;
};

// Every run, from the first page, unless the run before stopped part way through them: then from
// where it stopped, so a day with more pages than a run has room for is still read to its end (#156).
// A run that finishes them starts the next round in the run after. CallSling pages newest first, as
// with the daily read, so a resumed page repeats rows and skips none; one resumed after midnight
// reads the new day's page, and the daily read catches what that misses.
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
  // Pages of the daily read this run, so one that got none goes first next time.
  let dailyPages = 0;
  const dailyDue = () =>
    !state.dailyReadAt || state.dailyReadAt.slice(0, 10) < new Date(deps.now()).toISOString().slice(0, 10);
  let lastAnswer: CallSlingAnswer | null = null;
  const end = (outcome: SyncOutcome, message: string): SyncRun => ({
    outcome,
    message,
    ...run,
    state,
    lastAnswer,
  });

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
        // Today's and yesterday's reads went first and filled the run, so the daily read goes first
        // next time; otherwise a busy day would hold it up for good.
        state.dailyFirst = dailyPages === 0 && (state.daily !== null || dailyDue());
        return end("out-of-time", `Stopped at the run's time limit after ${describeRun(run)} The next run resumes there.`);
      }
      if (due > deps.now()) await deps.sleep(due - deps.now());
      state.lastRequestAt = new Date(deps.now()).toISOString();
      const answer = await deps.call(read.endpoint, { ...read.body, page, per_page: PER_PAGE });
      run.requests++;
      if (cycle === state.daily) dailyPages++;
      lastAnswer = answer;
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

  async function recentTurn(): Promise<SyncRun | null> {
    state.recent ??= cycleOf(RECENT, deps.now());
    const stopped = await work(state.recent);
    if (stopped) return stopped;
    state.recent = null;
    return null;
  }

  async function dailyTurn(): Promise<SyncRun | null> {
    if (!state.daily && dailyDue()) state.daily = cycleOf(DAILY, deps.now());
    if (!state.daily) return null;
    const stopped = await work(state.daily);
    if (stopped) return stopped;
    state.dailyReadAt = state.daily.plannedAt;
    state.daily = null;
    await deps.save(state);
    return null;
  }

  // Today and yesterday first, so a daily read that keeps failing never holds them up; the daily
  // read first when the run before left it no time.
  const turns = state.dailyFirst ? [dailyTurn, recentTurn] : [recentTurn, dailyTurn];
  state.dailyFirst = false;
  for (const turn of turns) {
    const stopped = await turn();
    if (stopped) return stopped;
  }
  return end("done", `Read ${describeRun(run)}`);
}

function describeRun({ requests, rows, stored }: { requests: number; rows: number; stored: number }): string {
  return `${requests} ${requests === 1 ? "page" : "pages"}: ${rows} rows, ${stored} new or changed.`;
}

// What the CallSling page shows of the last run (public.callsling_sync).
export type SyncResult = Omit<SyncRun, "state" | "lastAnswer"> & { startedAt: string };

// The sync function's side of the database and secrets.
export type SyncRequestDeps = Omit<SyncDeps, "call"> & {
  // Takes one of the tickets the database's timer issues with each call (*_callsling_sync.sql);
  // whether it was a real one, not yet used.
  redeem: (ticket: string) => Promise<boolean>;
  // The kept state, held for this run; null while another run holds it.
  claim: () => Promise<SyncState | null>;
  // The relay call, with the secrets it carries, so none of them is ever recorded; or why there's
  // no relay to call, and which part of the chain that is.
  relay: () =>
    | { call: SyncDeps["call"]; secrets: string[] }
    | { missing: string; link: Extract<ChainLink, "api-key" | "relay-secret"> };
  // Keeps the state and the run's result, and lets the next run hold the state.
  finish: (state: SyncState, result: SyncResult) => Promise<void>;
  // Whether a signature key is set in Lovable, for Health's signature-key row.
  signatureKeySet: () => boolean;
  // Records Health's results (public.record_health(), #98).
  record: (results: HealthResult[]) => Promise<void>;
};

// The timer calls this every 15 minutes with a fresh ticket, and nothing else can: the address is
// public (the gateway's JWT check is off for it), so a ticket is its credential.
export async function handleSyncRequest(request: Request, deps: SyncRequestDeps): Promise<Response> {
  const calledAt = deps.now();
  const storeBy = <T>(work: Promise<T>) => answerBy(calledAt + STORE_DEADLINE_MS, deps.now, work);
  const finishBy = <T>(work: Promise<T>) => answerBy(calledAt + FINISH_DEADLINE_MS, deps.now, work);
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
    run = { outcome: "failed", message: relay.missing, requests: 0, rows: 0, stored: 0, state, lastAnswer: null };
  } else {
    secrets = relay.secrets;
    // What was last kept, so a run that breaks off doesn't undo its progress.
    let saved = state;
    const save = async (next: SyncState) => {
      await storeBy(deps.save(next));
      saved = structuredClone(next);
    };
    const store = (rows: ApiRow[]) => storeBy(deps.store(rows));
    try {
      run = await runSync(state, { ...deps, save, store, call: relay.call });
    } catch (cause) {
      run = {
        outcome: "failed",
        message: reasonOf(cause),
        requests: 0,
        rows: 0,
        stored: 0,
        state: saved,
        lastAnswer: null,
      };
    }
  }
  const { state: left, lastAnswer: _, ...rest } = run;
  const result = { ...rest, message: secrets.reduce((text, secret) => redactKey(text, secret), rest.message), startedAt };
  try {
    await finishBy(deps.finish(left, result));
  } catch (cause) {
    return json(500, { error: `The run's result wasn't recorded: ${reasonOf(cause)}` });
  }
  // Health is a report on the run: failing to record it doesn't fail the run.
  try {
    await finishBy(deps.record([...healthOf(run, relay, secrets), signatureKeyResult(deps.signatureKeySet())]));
  } catch (cause) {
    console.error("Could not record Health", cause);
  }
  return json(200, result);
}

// What a run tells Health of the chain: how far its last request got, or why it sent none. A run
// still inside CallSling's pause asked nothing, so only the rate limit is known.
function healthOf(run: SyncRun, relay: ReturnType<SyncRequestDeps["relay"]>, secrets: string[]): HealthResult[] {
  if ("missing" in relay) {
    return chainResults({ kind: relay.link === "api-key" ? "no-api-key" : "relay-missing", reason: relay.missing }, secrets);
  }
  if (run.outcome === "waiting") {
    return [
      {
        system: "callsling",
        key: "rate-limit",
        status: "warn",
        message: secrets.reduce((text, secret) => redactKey(text, secret), run.message),
        retry_at: run.state.pausedUntil,
      },
    ];
  }
  if (!run.lastAnswer) return [];
  const retryAt = run.outcome === "rate-limited" ? run.state.pausedUntil : null;
  return chainResults({ kind: "answer", answer: run.lastAnswer, retryAt }, secrets);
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

// The database's answer, unless it hasn't come by `at` (on the run's clock): then the run goes on
// without it, as if the database had failed.
function answerBy<T>(at: number, now: () => number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("the database didn't answer within the run's time limit")),
      Math.max(0, at - now()),
    );
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

function reasonOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (isObject(cause) && typeof cause["message"] === "string") return cause["message"];
  return String(cause);
}

// CallSling's rate-limit codes (2026-10-20, #24), under `error` or at the top of its answer; its
// message if it is one.
function rateLimitIn(parsed: unknown): string | null {
  const code = codeIn(parsed);
  if (code === null || !RATE_LIMIT_CODES.includes(code)) return null;
  const said = isObject(parsed) && isObject(parsed["error"]) ? parsed["error"] : parsed;
  return isObject(said) && typeof said["message"] === "string" ? said["message"] : `code ${code}.`;
}

function totalPages(parsed: unknown): number {
  const data = isObject(parsed) ? parsed["data"] : null;
  const pages = isObject(data) ? data["total_pages"] : null;
  return typeof pages === "number" ? pages : 1;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
