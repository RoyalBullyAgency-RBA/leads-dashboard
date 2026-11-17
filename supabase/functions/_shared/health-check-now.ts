// Health's "Check now" (#100, spec #95): runs the checks on the spot, so a fix is confirmed straight
// away. One light request to CallSling through the relay (callsling-api.ts), at the sync's pace and under
// its lock; while CallSling has paused us, or a sync run is asking, only a GET to the relay, which
// proves our server and the relay secret without reaching CallSling. Then one waiting recording,
// through the recordings step's own code, and the database's own check. Plain Web APIs only, with
// the relay, the database and the clock passed in, so the edge function and the tests share it.
import { parse, type CallSlingAnswer } from "./callsling-api.ts";
import {
  LABELS,
  RATE_LIMIT_CODES,
  chainResults,
  codeIn,
  relayProbeResults,
  signatureKeyResult,
  type ChainLink,
  type HealthResult,
} from "./callsling-health.ts";
import { API_KEY_SECRET } from "./callsling-keys.ts";
import { runRecordings, type RecordingDeps } from "./callsling-recordings.ts";
import { RATE_LIMIT_PAUSE_MS, REQUEST_GAP_MS, type SyncDeps, type SyncState } from "./callsling-sync.ts";

export type CheckNowDeps = {
  // Whether the request's token is a signed-in user's: the gateway's JWT check also passes the
  // project's public key, so the handler checks for a real user itself.
  signedIn: (token: string) => Promise<boolean>;
  // The relay as set in Lovable, with the secrets its calls carry so none is ever recorded; `call`
  // is null without an API key. Or why there's no relay to call.
  connection: () =>
    | { missing: string }
    | {
        probe: () => Promise<CallSlingAnswer>;
        call: SyncDeps["call"] | null;
        secrets: string[];
      };
  // Whether a signature key is set in Lovable, for Health's signature-key row.
  signatureKeySet: () => boolean;
  // The sync's kept state, read without holding it.
  readSync: () => Promise<SyncState>;
  // The sync's state, held so a sync run and "Check now" never ask CallSling at once; null while a
  // sync run holds it.
  claimSync: () => Promise<SyncState | null>;
  // Keeps when the request was made, and any pause it met, and lets the sync hold the state again.
  releaseSync: (state: Pick<SyncState, "lastRequestAt" | "pausedUntil">) => Promise<void>;
  // The recordings step's side of the queue and storage.
  recordings: Omit<RecordingDeps, "now" | "sleep">;
  // Records Health's recordings row from the queue (*_callsling_recordings_gone.sql).
  recordRecordingsHealth: () => Promise<void>;
  // The database's own check of the sync, webhook and refused-deliveries rows (*_health.sql).
  checkDatabase: () => Promise<void>;
  // Records Health's results (public.record_health()).
  record: (results: HealthResult[]) => Promise<void>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

export async function handleCheckNowRequest(request: Request, deps: CheckNowDeps): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!token || !(await deps.signedIn(token))) return json(401, { error: "Sign in first" });
  try {
    return await checkNow(deps);
  } catch (cause) {
    return json(500, { error: `Check now couldn't finish: ${reasonOf(cause)}` });
  }
}

async function checkNow(deps: CheckNowDeps): Promise<Response> {
  const connection = deps.connection();
  const results: HealthResult[] = [signatureKeyResult(deps.signatureKeySet())];
  let said: string;
  if ("missing" in connection) {
    results.unshift(...chainResults({ kind: "relay-missing", reason: connection.missing }, []));
    said = `Sent nothing: ${connection.missing}.`;
  } else {
    const asked = await askCallSling(connection, deps);
    results.unshift(...asked.results);
    said = asked.said;
  }
  await deps.record(results);
  const recordings = await tryOneRecording(deps);
  await deps.recordRecordingsHealth();
  await deps.checkDatabase();
  return json(200, { message: `${said} ${summaryOf(results)} Recordings: ${recordings}`, results });
}

// The one light request the API test has always sent, after the sync's last request plus its gap,
// holding the sync's lock. While CallSling has paused us, or a sync run holds the lock, only the
// GET to the relay, so checking never lengthens a lockout or trips the rate limit.
async function askCallSling(
  { call, probe, secrets }: Extract<ReturnType<CheckNowDeps["connection"]>, { secrets: string[] }>,
  deps: CheckNowDeps,
): Promise<{ results: HealthResult[]; said: string }> {
  const probed = async () => relayProbeResults(await probe(), secrets);
  if (!call) {
    return {
      results: [
        ...(await probed()),
        ...chainResults(
          { kind: "no-api-key", reason: `No API key set in Lovable yet (secret ${API_KEY_SECRET})` },
          secrets,
        ),
      ],
      said: "Sent CallSling nothing:",
    };
  }
  const pausedOnly = async (pausedUntil: string) => {
    const paused = `Paused by CallSling until ${pausedUntil}.`;
    return {
      results: [
        ...(await probed()),
        { system: "callsling", key: "rate-limit", status: "warn", message: paused, retry_at: pausedUntil } as const,
      ],
      said: `${paused} Checked only our server and the relay secret:`,
    };
  };
  const { pausedUntil } = await deps.readSync();
  if (pausing(pausedUntil, deps.now())) return pausedOnly(pausedUntil);
  const state = await deps.claimSync();
  if (!state) {
    return {
      results: await probed(),
      said: "A sync run was asking CallSling, so only our server and the relay secret were checked:",
    };
  }
  // A pause a sync run or another check saved since the read above is kept, and kept to.
  if (pausing(state.pausedUntil, deps.now())) {
    await deps.releaseSync({ lastRequestAt: state.lastRequestAt, pausedUntil: state.pausedUntil });
    return pausedOnly(state.pausedUntil);
  }
  let answer: CallSlingAnswer;
  // A pause that has passed is over, as it is for the sync; a rate-limit answer starts a new one,
  // which the sync keeps to as well.
  let paused: string | null = null;
  try {
    const due = state.lastRequestAt ? Date.parse(state.lastRequestAt) + REQUEST_GAP_MS : 0;
    if (due > deps.now()) await deps.sleep(due - deps.now());
    state.lastRequestAt = new Date(deps.now()).toISOString();
    answer = await call("all-calls", { page: 1, per_page: 1, date_range: "today" });
    const code = answer.kind === "answered" ? codeIn(parse(answer.body)) : null;
    if (code !== null && RATE_LIMIT_CODES.includes(code)) {
      paused = new Date(deps.now() + RATE_LIMIT_PAUSE_MS).toISOString();
    }
  } finally {
    await deps.releaseSync({ lastRequestAt: state.lastRequestAt, pausedUntil: paused });
  }
  return {
    results: chainResults({ kind: "answer", answer, retryAt: paused }, secrets),
    said: paused ? `Asked CallSling once, and it paused us until ${paused}:` : "Asked CallSling once:",
  };
}

function pausing(pausedUntil: string | null, now: number): pausedUntil is string {
  return pausedUntil !== null && Date.parse(pausedUntil) > now;
}

// The recordings step's own run, given one recording at most.
async function tryOneRecording(deps: CheckNowDeps): Promise<string> {
  let claimed = false;
  const run = await runRecordings({
    ...deps.recordings,
    claim: async () => {
      if (claimed) return null;
      claimed = true;
      return deps.recordings.claim();
    },
    now: deps.now,
    sleep: deps.sleep,
  });
  return run.message;
}

// "all OK.", "nothing failed." beside a warning (a pause, said before it), or each failed row with
// its message.
function summaryOf(results: HealthResult[]): string {
  const failed = results.filter((r) => r.status === "failed");
  if (!failed.length) return results.some((r) => r.status === "warn") ? "nothing failed." : "all OK.";
  return failed.map((r) => `${labelOf(r.key)}: ${r.message}`).join(" ");
}

function labelOf(key: string): string {
  return key in LABELS ? LABELS[key as ChainLink] : key === "signature-key" ? "Signature key" : key;
}

function reasonOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (typeof cause === "object" && cause !== null && typeof (cause as { message?: unknown }).message === "string") {
    return (cause as { message: string }).message;
  }
  return String(cause);
}

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json" } });
}
