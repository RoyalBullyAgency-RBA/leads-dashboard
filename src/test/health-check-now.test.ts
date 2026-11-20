// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { CallSlingAnswer } from "../../supabase/functions/_shared/callsling-api";
import type { HealthResult } from "../../supabase/functions/_shared/callsling-health";
import type { Queued } from "../../supabase/functions/_shared/callsling-recordings";
import { emptySyncState, type SyncState } from "../../supabase/functions/_shared/callsling-sync";
import {
  handleCheckNowRequest,
  type CheckNowDeps,
} from "../../supabase/functions/_shared/health-check-now";

const START = Date.parse("2026-10-26T12:00:00Z");
const API_KEY = "made-up-api-key";
const RELAY_SECRET = "made-up-relay-secret";

// CallSling's answer to the light request when all is well (2026-10-20, #24), with no rows.
const ACCEPTED: CallSlingAnswer = {
  kind: "answered",
  status: 200,
  body: JSON.stringify({
    status: "success",
    data: { calls: [] },
    message: "Data fetched successfully",
  }),
};
// The relay's own refusal of a GET that carries the right secret (relay/index.php).
const GET_REFUSED: CallSlingAnswer = {
  kind: "refused",
  status: 405,
  reason: "Only POST is relayed",
};

type Options = {
  // Whether the signed-in account is on the staff list (#241).
  staff?: boolean;
  sync?: Partial<SyncState>;
  // A sync run holds the sync's lock.
  syncRunning?: boolean;
  // A pause a sync run or another check saves between "Check now" reading the sync's state and
  // claiming it.
  pausedBeforeClaim?: string;
  answer?: CallSlingAnswer;
  probeAnswer?: CallSlingAnswer;
  apiKey?: boolean;
  relay?: boolean;
  queue?: Queued[];
};

// A fake relay, CallSling, recordings queue and database, each step recorded with the fake clock's
// time.
function fake(options: Options = {}) {
  let clock = START;
  const sync: SyncState = { ...emptySyncState(), ...options.sync };
  let lock = options.syncRunning ? "sync" : null;
  const queue = [...(options.queue ?? [])];
  const seen = {
    requests: [] as { at: number; endpoint: string; body: unknown; lockHeld: boolean }[],
    probes: [] as number[],
    recorded: [] as HealthResult[][],
    released: [] as Pick<SyncState, "lastRequestAt" | "pausedUntil">[],
    claimed: [] as string[],
    recordingsHealth: 0,
    databaseChecks: 0,
  };
  const deps: CheckNowDeps = {
    whoIs: async (token) =>
      token === "signed-in-token"
        ? { email: "stefan@example.com", staff: options.staff ?? true }
        : null,
    connection: () =>
      options.relay === false
        ? {
            missing:
              "No relay set up in Lovable yet (secrets CALLSLING_RELAY_URL, CALLSLING_RELAY_SECRET)",
          }
        : {
            secrets: [API_KEY, RELAY_SECRET],
            probe: async () => {
              seen.probes.push(clock);
              return options.probeAnswer ?? GET_REFUSED;
            },
            call:
              options.apiKey === false
                ? null
                : async (endpoint, body) => {
                    seen.requests.push({ at: clock, endpoint, body, lockHeld: lock === "check" });
                    return options.answer ?? ACCEPTED;
                  },
          },
    signatureKeySet: () => true,
    readSync: async () => structuredClone(sync),
    claimSync: async () => {
      if (lock) return null;
      lock = "check";
      if (options.pausedBeforeClaim) sync.pausedUntil = options.pausedBeforeClaim;
      return structuredClone(sync);
    },
    releaseSync: async (state) => {
      seen.released.push(state);
      Object.assign(sync, state);
      lock = null;
    },
    recordings: {
      claim: async () => queue.shift() ?? null,
      fetch: async () =>
        new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/x-wav" } }),
      keep: async () => {},
      stored: async (callId) => {
        seen.claimed.push(callId);
      },
      failed: async () => {},
    },
    recordRecordingsHealth: async () => {
      seen.recordingsHealth++;
    },
    checkDatabase: async () => {
      seen.databaseChecks++;
    },
    record: async (results) => {
      seen.recorded.push(results);
    },
    now: () => clock,
    sleep: async (ms) => {
      clock += ms;
    },
  };
  return { deps, seen, sync };
}

const post = (token: string | null = "signed-in-token") =>
  new Request("https://example.supabase.co/functions/v1/health-check-now", {
    method: "POST",
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });

describe("Check now", () => {
  it.each([
    ["no token", null],
    ["a token that isn't a signed-in user's", "the-public-key"],
  ])("refuses a request with %s, checking nothing", async (_, token) => {
    const { deps, seen } = fake();

    const response = await handleCheckNowRequest(post(token), deps);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "Sign in first" });
    expect(seen.requests).toEqual([]);
    expect(seen.probes).toEqual([]);
    expect(seen.recorded).toEqual([]);
    expect(seen.databaseChecks).toBe(0);
  });

  it("refuses an account not on the staff list, checking nothing", async () => {
    const { deps, seen } = fake({ staff: false });

    const response = await handleCheckNowRequest(post("signed-in-token"), deps);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Only Royal Bully staff can do this." });
    expect(seen.requests).toEqual([]);
    expect(seen.probes).toEqual([]);
    expect(seen.recorded).toEqual([]);
    expect(seen.databaseChecks).toBe(0);
  });

  it("asks CallSling once, holding the sync's lock, and records the chain and the signature key", async () => {
    const { deps, seen } = fake();

    const response = await handleCheckNowRequest(post(), deps);

    expect(response.status).toBe(200);
    expect(seen.requests).toEqual([
      {
        at: START,
        endpoint: "all-calls",
        body: { page: 1, per_page: 1, date_range: "today" },
        lockHeld: true,
      },
    ]);
    expect(seen.probes).toEqual([]);
    expect(statuses(seen.recorded)).toEqual({
      server: "ok",
      "relay-secret": "ok",
      allowlist: "ok",
      "api-key": "ok",
      "rate-limit": "ok",
      "signature-key": "ok",
    });
    expect(seen.released).toEqual([
      { lastRequestAt: new Date(START).toISOString(), pausedUntil: null },
    ]);
    expect((await response.json()).message).toMatch(/^Asked CallSling once: all OK\./);
  });

  it("keeps CallSling's pace of one request every 10 s with the sync's last request", async () => {
    const { deps, seen } = fake({ sync: { lastRequestAt: new Date(START - 4_000).toISOString() } });

    await handleCheckNowRequest(post(), deps);

    expect(seen.requests.map((r) => r.at)).toEqual([START + 6_000]);
  });

  it("says where the chain failed, with no key or secret in what it records or answers", async () => {
    const { deps, seen } = fake({
      answer: {
        kind: "answered",
        status: 401,
        body: JSON.stringify({
          error: { code: 1001, message: `HTTP Token: Access denied ${API_KEY}` },
        }),
      },
    });

    const response = await handleCheckNowRequest(post(), deps);
    const text = JSON.stringify(await response.json()) + JSON.stringify(seen.recorded);

    expect(statuses(seen.recorded)).toMatchObject({
      allowlist: "ok",
      "api-key": "failed",
      "rate-limit": "not-reached",
    });
    expect(text).toContain("API key: CallSling answered 401: HTTP Token: Access denied");
    expect(text).not.toContain(API_KEY);
    expect(text).not.toContain(RELAY_SECRET);
  });

  it("leaves CallSling alone while it has paused us, and checks our server and the relay secret", async () => {
    const pausedUntil = new Date(START + 6 * 60_000).toISOString();
    const { deps, seen } = fake({ sync: { pausedUntil } });

    const response = await handleCheckNowRequest(post(), deps);

    expect(seen.requests).toEqual([]);
    expect(seen.probes).toEqual([START]);
    expect(seen.released).toEqual([]);
    expect(statuses(seen.recorded)).toEqual({
      server: "ok",
      "relay-secret": "ok",
      "rate-limit": "warn",
      "signature-key": "ok",
    });
    const rateLimit = seen.recorded.flat().find((r) => r.key === "rate-limit");
    expect(rateLimit).toMatchObject({
      message: `Paused by CallSling until ${pausedUntil}.`,
      retry_at: pausedUntil,
    });
    expect((await response.json()).message).toMatch(`Paused by CallSling until ${pausedUntil}.`);
  });

  it("keeps a pause saved while it claimed the sync's lock, and leaves CallSling alone", async () => {
    const pausedUntil = new Date(START + 10 * 60_000).toISOString();
    const { deps, seen } = fake({ pausedBeforeClaim: pausedUntil });

    const response = await handleCheckNowRequest(post(), deps);

    expect(seen.requests).toEqual([]);
    expect(seen.probes).toEqual([START]);
    expect(seen.released).toEqual([{ lastRequestAt: null, pausedUntil }]);
    expect(seen.recorded.flat().find((r) => r.key === "rate-limit")).toMatchObject({
      status: "warn",
      retry_at: pausedUntil,
    });
    expect((await response.json()).message).toMatch(`Paused by CallSling until ${pausedUntil}.`);
  });

  it("checks only our server and the relay secret while a sync run is asking CallSling", async () => {
    const { deps, seen } = fake({ syncRunning: true });

    const response = await handleCheckNowRequest(post(), deps);

    expect(seen.requests).toEqual([]);
    expect(seen.probes).toEqual([START]);
    expect(statuses(seen.recorded)).toEqual({
      server: "ok",
      "relay-secret": "ok",
      "signature-key": "ok",
    });
    expect((await response.json()).message).toMatch(/A sync run was asking CallSling/);
  });

  it("says the relay secret failed when the relay refuses the GET's secret", async () => {
    const { deps, seen } = fake({
      syncRunning: true,
      probeAnswer: { kind: "refused", status: 401, reason: "Missing or wrong relay secret" },
    });

    await handleCheckNowRequest(post(), deps);

    expect(statuses(seen.recorded)).toEqual({
      server: "ok",
      "relay-secret": "failed",
      "signature-key": "ok",
    });
  });

  it("pauses the sync too when CallSling answers with its rate limit", async () => {
    const { deps, seen } = fake({
      answer: {
        kind: "answered",
        status: 200,
        body: JSON.stringify({
          status: false,
          error: { code: 1014, message: "Please try after 10 minutes" },
        }),
      },
    });

    const response = await handleCheckNowRequest(post(), deps);

    const pausedUntil = new Date(START + 10 * 60_000).toISOString();
    expect(seen.released).toEqual([{ lastRequestAt: new Date(START).toISOString(), pausedUntil }]);
    expect(seen.recorded.flat().find((r) => r.key === "rate-limit")).toMatchObject({
      status: "warn",
      retry_at: pausedUntil,
    });
    const { message } = await response.json();
    expect(message).toMatch(
      `Asked CallSling once, and it paused us until ${pausedUntil}: nothing failed.`,
    );
    expect(message).not.toMatch("all OK");
  });

  it("tries one waiting recording, records the recordings row, and runs the database's check", async () => {
    const queued = (callId: string): Queued => ({
      callId,
      recordingUrl: `https://callsling.example/recording/${callId}`,
      attempts: 1,
      firstNotFoundAt: null,
    });
    const { deps, seen } = fake({ queue: [queued("1001"), queued("1002")] });

    const response = await handleCheckNowRequest(post(), deps);

    expect(seen.claimed).toEqual(["1001"]);
    expect(seen.recordingsHealth).toBe(1);
    expect(seen.databaseChecks).toBe(1);
    expect((await response.json()).message).toMatch(/Kept 1 recording/);
  });

  it("says no recording was waiting when none is", async () => {
    const { deps, seen } = fake();

    const response = await handleCheckNowRequest(post(), deps);

    expect(seen.recordingsHealth).toBe(1);
    expect((await response.json()).message).toMatch(/No recording was waiting\./);
  });

  it("answers with the reason when Health couldn't be recorded", async () => {
    const { deps } = fake();
    deps.record = async () => {
      throw new Error("permission denied for function record_health");
    };

    const response = await handleCheckNowRequest(post(), deps);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "Check now couldn't finish: permission denied for function record_health",
    });
  });
});

// Each recorded row's latest status, by key.
function statuses(recorded: HealthResult[][]): Record<string, string> {
  return Object.fromEntries(recorded.flat().map((r) => [r.key, r.status]));
}
