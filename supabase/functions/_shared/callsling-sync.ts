import { objectOf, parse, relayFailureOf, type CallSlingAnswer } from "./callsling-api.ts";
import {
  RATE_LIMIT_CODES,
  chainResults,
  codeIn,
  messageIn,
  signatureKeyResult,
  type ChainLink,
  type HealthResult,
} from "./callsling-health.ts";
import { redactKey } from "./callsling-keys.ts";
import { ENDPOINT_NAMES, rowsOfPage, type ApiRow, type Endpoint } from "./callsling-rows.ts";
import { booleanIn, numberIn, textIn, textOrNullIn, type Row } from "./rows.ts";

export const PER_PAGE = 100;

// 18 requests 0.5 s apart locked the key out for 10 minutes; 37 at 10 s did not.
export const REQUEST_GAP_MS = 10_000;

export const RATE_LIMIT_PAUSE_MS = 10 * 60_000;

// An edge function may run 150 s; this leaves the last request time to finish.
const RUN_BUDGET_MS = 90_000;

// Past this, a held-up database ends the run with a reason, inside the 150 s.
const STORE_DEADLINE_MS = 135_000;
const FINISH_DEADLINE_MS = 145_000;

type Read = { endpoint: Endpoint; body: Record<string, unknown> };

type Cycle = { plannedAt: string; reads: Read[]; next: { read: number; page: number } };

export type SyncState = {
  recent: Cycle | null;
  daily: Cycle | null;
  dailyFirst: boolean;
  dailyReadAt: string | null;
  lastRequestAt: string | null;
  pausedUntil: string | null;
};

export function emptySyncState(): SyncState {
  return {
    recent: null,
    daily: null,
    dailyFirst: false,
    dailyReadAt: null,
    lastRequestAt: null,
    pausedUntil: null,
  };
}

/** The columns of callsling_sync that keep `state`. */
export function syncColumnsOf(state: SyncState) {
  return {
    recent_cycle: state.recent,
    daily_cycle: state.daily,
    daily_first: state.dailyFirst,
    daily_read_at: state.dailyReadAt,
    last_request_at: state.lastRequestAt,
    paused_until: state.pausedUntil,
  };
}

/** The state a callsling_sync row keeps, read back from its columns. */
export function syncStateOf(row: Row): SyncState {
  return {
    recent: savedCycleOf(row["recent_cycle"]),
    daily: savedCycleOf(row["daily_cycle"]),
    dailyFirst: booleanIn(row, "daily_first"),
    dailyReadAt: textOrNullIn(row, "daily_read_at"),
    lastRequestAt: textOrNullIn(row, "last_request_at"),
    pausedUntil: textOrNullIn(row, "paused_until"),
  };
}

function savedCycleOf(value: unknown): Cycle | null {
  if (value === null) return null;
  const cycle = objectOf(value);
  const reads: unknown = cycle?.["reads"];
  const next = objectOf(cycle?.["next"]);
  if (cycle === null || !Array.isArray(reads) || next === null) {
    throw new Error("The sync's saved cycle isn't one it wrote");
  }
  return {
    plannedAt: textIn(cycle, "plannedAt"),
    reads: reads.map(savedReadOf),
    next: { read: numberIn(next, "read"), page: numberIn(next, "page") },
  };
}

function savedReadOf(value: unknown): Read {
  const read = objectOf(value);
  const body = objectOf(read?.["body"]);
  const endpoint = ENDPOINT_NAMES.find((name) => name === read?.["endpoint"]);
  if (body === null || endpoint === undefined) {
    throw new Error("The sync's saved cycle has a read it didn't write");
  }
  return { endpoint, body };
}

export type SyncDeps = {
  call: (endpoint: Endpoint, body: Record<string, unknown>) => Promise<CallSlingAnswer>;
  store: (rows: ApiRow[]) => Promise<number>;
  save: (state: SyncState) => Promise<void>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

type SyncOutcome = "done" | "out-of-time" | "waiting" | "rate-limited" | "failed";

export type SyncRun = {
  outcome: SyncOutcome;
  message: string;
  requests: number;
  rows: number;
  stored: number;
  state: SyncState;
  lastAnswer: CallSlingAnswer | null;
};

// CallSling pages newest first, so a resumed page repeats rows and skips none.
const RECENT: Read[] = [
  { endpoint: "all-calls", body: { date_range: "today" } },
  { endpoint: "all-calls", body: { date_range: "yesterday" } },
  { endpoint: "all-text", body: { date_range: "today" } },
  { endpoint: "all-text", body: { date_range: "yesterday" } },
];

// Catches calls CallSling changes later, and new numbers, companies and campaigns.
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
  let dailyPages = 0;
  const dailyDue = () =>
    state.dailyReadAt === null ||
    state.dailyReadAt === "" ||
    state.dailyReadAt.slice(0, 10) < new Date(deps.now()).toISOString().slice(0, 10);
  let lastAnswer: CallSlingAnswer | null = null;
  const end = (outcome: SyncOutcome, message: string): SyncRun => ({
    outcome,
    message,
    ...run,
    state,
    lastAnswer,
  });

  if (
    state.pausedUntil !== null &&
    state.pausedUntil !== "" &&
    Date.parse(state.pausedUntil) > deps.now()
  ) {
    return end("waiting", `CallSling's rate limit: waiting until ${state.pausedUntil} to resume.`);
  }
  state.pausedUntil = null;

  async function work(cycle: Cycle): Promise<SyncRun | null> {
    for (let read = cycle.reads[cycle.next.read]; read; read = cycle.reads[cycle.next.read]) {
      const page = cycle.next.page;
      const due =
        state.lastRequestAt !== null && state.lastRequestAt !== ""
          ? Date.parse(state.lastRequestAt) + REQUEST_GAP_MS
          : 0;
      if (Math.max(due, deps.now()) - startedAt >= budgetMs) {
        // Otherwise a busy day would hold the daily read up for good.
        state.dailyFirst = dailyPages === 0 && (state.daily !== null || dailyDue());
        return end(
          "out-of-time",
          `Stopped at the run's time limit after ${describeRun(run)} The next run resumes there.`,
        );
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
        return end("failed", relayFailureOf(answer));
      }
      const parsed = parse(answer.body);
      const limited = rateLimitIn(parsed);
      if (limited !== null && limited !== "") {
        state.pausedUntil = new Date(deps.now() + RATE_LIMIT_PAUSE_MS).toISOString();
        await deps.save(state);
        return end(
          "rate-limited",
          `CallSling's rate limit: ${limited} The sync resumes after ${state.pausedUntil}.`,
        );
      }
      const where = [read.endpoint, read.body["date_range"], "page", page]
        .filter(Boolean)
        .join(" ");
      const rows = rowsOfPage({ endpoint: read.endpoint, page: parsed, readAt, feed: "sync" });
      if ("problem" in rows) {
        await deps.save(state);
        const said = messageIn(parsed);
        return end(
          "failed",
          `CallSling answered ${String(answer.status)}${said !== null ? `: ${said}` : `, but ${where} ${rows.problem}`}`,
        );
      }
      run.rows += rows.rows.length;
      try {
        if (rows.rows.length > 0) run.stored += await deps.store(rows.rows);
      } catch (cause) {
        await deps.save(state);
        return end("failed", `${where} wasn't stored: ${reasonOf(cause)}`);
      }
      const more = page < totalPages(parsed) && rows.rows.length > 0;
      cycle.next = more
        ? { read: cycle.next.read, page: page + 1 }
        : { read: cycle.next.read + 1, page: 1 };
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

  const turns = state.dailyFirst ? [dailyTurn, recentTurn] : [recentTurn, dailyTurn];
  state.dailyFirst = false;
  for (const turn of turns) {
    const stopped = await turn();
    if (stopped) return stopped;
  }
  return end("done", `Read ${describeRun(run)}`);
}

function describeRun({
  requests,
  rows,
  stored,
}: {
  requests: number;
  rows: number;
  stored: number;
}): string {
  return `${String(requests)} ${requests === 1 ? "page" : "pages"}: ${String(rows)} rows, ${String(stored)} new or changed.`;
}

export type SyncResult = Omit<SyncRun, "state" | "lastAnswer"> & { startedAt: string };

export type SyncRequestDeps = Omit<SyncDeps, "call"> & {
  redeem: (ticket: string) => Promise<boolean>;
  claim: () => Promise<SyncState | null>;
  relay: () =>
    | { call: SyncDeps["call"]; secrets: string[] }
    | { missing: string; link: Extract<ChainLink, "api-key" | "relay-secret"> };
  finish: (state: SyncState, result: SyncResult) => Promise<void>;
  signatureKeySet: () => boolean;
  record: (results: HealthResult[]) => Promise<void>;
};

// The address is public, so the one-time ticket is its credential.
export async function handleSyncRequest(
  request: Request,
  deps: SyncRequestDeps,
): Promise<Response> {
  const calledAt = deps.now();
  const storeBy = <T>(work: Promise<T>) => answerBy(calledAt + STORE_DEADLINE_MS, deps.now, work);
  const finishBy = <T>(work: Promise<T>) => answerBy(calledAt + FINISH_DEADLINE_MS, deps.now, work);
  if (request.method !== "POST") return json(405, { error: "Only POST is accepted" });
  const sent: unknown = await request.json().catch(() => null);
  const ticket = objectOf(sent)?.["ticket"];
  if (typeof ticket !== "string" || ticket === "" || !(await deps.redeem(ticket))) {
    return json(401, { error: "Only the sync's timer may start it" });
  }

  const state = await deps.claim();
  if (!state) return json(409, { error: "A sync run is already going" });
  const startedAt = new Date(deps.now()).toISOString();

  const relay = deps.relay();
  let run: SyncRun;
  let secrets: string[] = [];
  if ("missing" in relay) {
    run = {
      outcome: "failed",
      message: relay.missing,
      requests: 0,
      rows: 0,
      stored: 0,
      state,
      lastAnswer: null,
    };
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
  const result: SyncResult = {
    outcome: run.outcome,
    message: secrets.reduce((text, secret) => redactKey(text, secret), run.message),
    requests: run.requests,
    rows: run.rows,
    stored: run.stored,
    startedAt,
  };
  try {
    await finishBy(deps.finish(run.state, result));
  } catch (cause) {
    return json(500, { error: `The run's result wasn't recorded: ${reasonOf(cause)}` });
  }
  // Health is a report on the run: failing to record it doesn't fail the run.
  try {
    await finishBy(
      deps.record([...healthOf(run, relay, secrets), signatureKeyResult(deps.signatureKeySet())]),
    );
  } catch (cause) {
    console.error("Could not record Health", cause);
  }
  return json(200, result);
}

function healthOf(
  run: SyncRun,
  relay: ReturnType<SyncRequestDeps["relay"]>,
  secrets: string[],
): HealthResult[] {
  if ("missing" in relay) {
    return chainResults(
      { kind: relay.link === "api-key" ? "no-api-key" : "relay-missing", reason: relay.missing },
      secrets,
    );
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
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function answerBy<T>(at: number, now: () => number, work: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => {
        reject(new Error("the database didn't answer within the run's time limit"));
      },
      Math.max(0, at - now()),
    );
  });
  return Promise.race([work, late]).finally(() => {
    clearTimeout(timer);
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

function rateLimitIn(parsed: unknown): string | null {
  const code = codeIn(parsed);
  if (code === null || !RATE_LIMIT_CODES.includes(code)) return null;
  const fields = objectOf(parsed);
  const said = objectOf(fields?.["error"]) ?? fields;
  const message = said?.["message"];
  return typeof message === "string" ? message : `code ${String(code)}.`;
}

function totalPages(parsed: unknown): number {
  const pages = objectOf(objectOf(parsed)?.["data"])?.["total_pages"];
  return typeof pages === "number" ? pages : 1;
}
