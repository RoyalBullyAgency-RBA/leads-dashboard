// @vitest-environment node
import { describe, expect, it } from "vitest";
import { z } from "zod";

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

const ACCEPTED: CallSlingAnswer = {
  kind: "answered",
  status: 200,
  body: JSON.stringify({
    status: "success",
    data: { calls: [] },
    message: "Data fetched successfully",
  }),
};
const GET_REFUSED: CallSlingAnswer = {
  kind: "refused",
  status: 405,
  reason: "Only POST is relayed",
};

type Options = {
  staff?: boolean;
  sync?: Partial<SyncState>;
  syncRunning?: boolean;
  pausedBeforeClaim?: string;
  answer?: CallSlingAnswer;
  probeAnswer?: CallSlingAnswer;
  apiKey?: boolean;
  relay?: boolean;
  queue?: Queued[];
};

type Seen = {
  requests: { at: number; endpoint: string; body: unknown; lockHeld: boolean }[];
  probes: number[];
  recorded: HealthResult[][];
  released: Pick<SyncState, "lastRequestAt" | "pausedUntil">[];
  claimed: string[];
  recordingsHealth: number;
  databaseChecks: number;
};

function fake(options: Options = {}) {
  let clock = START;
  const sync: SyncState = { ...emptySyncState(), ...options.sync };
  let lock = options.syncRunning === true ? "sync" : null;
  const queue = [...(options.queue ?? [])];
  const seen: Seen = {
    requests: [],
    probes: [],
    recorded: [],
    released: [],
    claimed: [],
    recordingsHealth: 0,
    databaseChecks: 0,
  };
  const deps: CheckNowDeps = {
    whoIs: (token) =>
      Promise.resolve(
        token === "signed-in-token"
          ? { email: "stefan@example.com", staff: options.staff ?? true }
          : null,
      ),
    connection: () =>
      options.relay === false
        ? {
            missing:
              "No relay set up in Lovable yet (secrets CALLSLING_RELAY_URL, CALLSLING_RELAY_SECRET)",
          }
        : {
            secrets: [API_KEY, RELAY_SECRET],
            probe: () => {
              seen.probes.push(clock);
              return Promise.resolve(options.probeAnswer ?? GET_REFUSED);
            },
            call:
              options.apiKey === false
                ? null
                : (endpoint, body) => {
                    seen.requests.push({ at: clock, endpoint, body, lockHeld: lock === "check" });
                    return Promise.resolve(options.answer ?? ACCEPTED);
                  },
          },
    signatureKeySet: () => true,
    readSync: () => Promise.resolve(structuredClone(sync)),
    claimSync: () => {
      if (lock !== null) return Promise.resolve(null);
      lock = "check";
      if (options.pausedBeforeClaim !== undefined) sync.pausedUntil = options.pausedBeforeClaim;
      return Promise.resolve(structuredClone(sync));
    },
    releaseSync: (state) => {
      seen.released.push(state);
      Object.assign(sync, state);
      lock = null;
      return Promise.resolve();
    },
    recordings: {
      claim: () => Promise.resolve(queue.shift() ?? null),
      fetch: () =>
        Promise.resolve(
          new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "audio/x-wav" } }),
        ),
      keep: () => Promise.resolve(),
      stored: (callId) => {
        seen.claimed.push(callId);
        return Promise.resolve();
      },
      failed: () => Promise.resolve(),
    },
    recordRecordingsHealth: () => {
      seen.recordingsHealth++;
      return Promise.resolve();
    },
    checkDatabase: () => {
      seen.databaseChecks++;
      return Promise.resolve();
    },
    record: (results) => {
      seen.recorded.push(results);
      return Promise.resolve();
    },
    now: () => clock,
    sleep: (ms) => {
      clock += ms;
      return Promise.resolve();
    },
  };
  return { deps, seen, sync };
}

const post = (token: string | null = "signed-in-token") =>
  new Request("https://example.supabase.co/functions/v1/health-check-now", {
    method: "POST",
    headers: token !== null ? { authorization: `Bearer ${token}` } : {},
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
    expect(await messageOf(response)).toMatch(/^Asked CallSling once: all OK\./);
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
    expect(await messageOf(response)).toMatch(`Paused by CallSling until ${pausedUntil}.`);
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
    expect(await messageOf(response)).toMatch(`Paused by CallSling until ${pausedUntil}.`);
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
    expect(await messageOf(response)).toMatch(/A sync run was asking CallSling/);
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
    const message = await messageOf(response);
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
    expect(await messageOf(response)).toMatch(/Kept 1 recording/);
  });

  it("says no recording was waiting when none is", async () => {
    const { deps, seen } = fake();

    const response = await handleCheckNowRequest(post(), deps);

    expect(seen.recordingsHealth).toBe(1);
    expect(await messageOf(response)).toMatch(/No recording was waiting\./);
  });

  it("answers with the reason when Health couldn't be recorded", async () => {
    const { deps } = fake();
    deps.record = () => Promise.reject(new Error("permission denied for function record_health"));

    const response = await handleCheckNowRequest(post(), deps);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "Check now couldn't finish: permission denied for function record_health",
    });
  });
});

function statuses(recorded: HealthResult[][]): Record<string, string> {
  return Object.fromEntries(recorded.flat().map((r) => [r.key, r.status]));
}

async function messageOf(response: Response): Promise<string> {
  return z.object({ message: z.string() }).parse(await response.json()).message;
}
