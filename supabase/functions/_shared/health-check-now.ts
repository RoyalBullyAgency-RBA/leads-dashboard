import { parse, type CallSlingAnswer } from "./callsling-api.ts";
import {
  CHAIN,
  LABELS,
  RATE_LIMIT_CODES,
  chainResults,
  codeIn,
  relayProbeResults,
  signatureKeyResult,
  type HealthResult,
} from "./callsling-health.ts";
import { API_KEY_SECRET } from "./callsling-keys.ts";
import { runRecordings, type RecordingDeps } from "./callsling-recordings.ts";
import {
  RATE_LIMIT_PAUSE_MS,
  REQUEST_GAP_MS,
  type SyncDeps,
  type SyncState,
} from "./callsling-sync.ts";
import { isRefusal, staffCaller, type WhoIs } from "./staff.ts";

/** The part of the sync's state a check reads and saves: it never runs a sync cycle. */
export type SyncTimes = Pick<SyncState, "lastRequestAt" | "pausedUntil">;

export type CheckNowDeps = {
  whoIs: WhoIs;
  connection: () =>
    | { missing: string }
    | {
        probe: () => Promise<CallSlingAnswer>;
        call: SyncDeps["call"] | null;
        secrets: string[];
      };
  signatureKeySet: () => boolean;
  readSync: () => Promise<SyncTimes>;
  claimSync: () => Promise<SyncTimes | null>;
  releaseSync: (state: SyncTimes) => Promise<void>;
  recordings: Omit<RecordingDeps, "now" | "sleep">;
  recordRecordingsHealth: () => Promise<void>;
  checkDatabase: () => Promise<void>;
  record: (results: HealthResult[]) => Promise<void>;
  now: () => number;
  sleep: (ms: number) => Promise<void>;
};

export async function handleCheckNowRequest(
  request: Request,
  deps: CheckNowDeps,
): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    const caller = await staffCaller(request, deps.whoIs);
    if (isRefusal(caller)) return json(caller.status, { error: caller.error });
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

// While CallSling has paused us or a sync holds the lock, only a GET to the relay: asking CallSling
// could lengthen a lockout.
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
          {
            kind: "no-api-key",
            reason: `No API key set in Lovable yet (secret ${API_KEY_SECRET})`,
          },
          secrets,
        ),
      ],
      said: "Sent CallSling nothing:",
    };
  }
  const pausedOnly = async (until: string) => {
    const notice = `Paused by CallSling until ${until}.`;
    return {
      results: [
        ...(await probed()),
        {
          system: "callsling",
          key: "rate-limit",
          status: "warn",
          message: notice,
          retry_at: until,
        } as const,
      ],
      said: `${notice} Checked only our server and the relay secret:`,
    };
  };
  const read = await deps.readSync();
  const readPause = pauseLeft(read.pausedUntil, deps.now());
  if (readPause !== null) return pausedOnly(readPause);
  const state = await deps.claimSync();
  if (!state) {
    return {
      results: await probed(),
      said: "A sync run was asking CallSling, so only our server and the relay secret were checked:",
    };
  }
  // A pause a sync run or another check saved since the read above is kept, and kept to.
  const claimedPause = pauseLeft(state.pausedUntil, deps.now());
  if (claimedPause !== null) {
    await deps.releaseSync({ lastRequestAt: state.lastRequestAt, pausedUntil: claimedPause });
    return pausedOnly(claimedPause);
  }
  let answer: CallSlingAnswer;
  let paused: string | null = null;
  try {
    const due =
      state.lastRequestAt !== null && state.lastRequestAt !== ""
        ? Date.parse(state.lastRequestAt) + REQUEST_GAP_MS
        : 0;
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
    said:
      paused !== null
        ? `Asked CallSling once, and it paused us until ${paused}:`
        : "Asked CallSling once:",
  };
}

// The pause, while it lasts.
function pauseLeft(pausedUntil: string | null, now: number): string | null {
  return pausedUntil !== null && Date.parse(pausedUntil) > now ? pausedUntil : null;
}

async function tryOneRecording(deps: CheckNowDeps): Promise<string> {
  let claimed = false;
  const run = await runRecordings({
    ...deps.recordings,
    claim: () => {
      if (claimed) return Promise.resolve(null);
      claimed = true;
      return deps.recordings.claim();
    },
    now: deps.now,
    sleep: deps.sleep,
  });
  return run.message;
}

function summaryOf(results: HealthResult[]): string {
  const failed = results.filter((r) => r.status === "failed");
  if (failed.length === 0)
    return results.some((r) => r.status === "warn") ? "nothing failed." : "all OK.";
  return failed.map((r) => `${labelOf(r.key)}: ${r.message}`).join(" ");
}

function labelOf(key: string): string {
  const link = CHAIN.find((each) => each === key);
  return link !== undefined ? LABELS[link] : key === "signature-key" ? "Signature key" : key;
}

function reasonOf(cause: unknown): string {
  if (cause instanceof Error) return cause.message;
  if (
    typeof cause === "object" &&
    cause !== null &&
    "message" in cause &&
    typeof cause.message === "string"
  ) {
    return cause.message;
  }
  return String(cause);
}

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, x-client-info, apikey, content-type",
};

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" },
  });
}
