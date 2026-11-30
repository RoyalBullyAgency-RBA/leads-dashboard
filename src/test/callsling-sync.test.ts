// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import type { CallSlingAnswer } from "../../supabase/functions/_shared/callsling-api";
import type { HealthResult } from "../../supabase/functions/_shared/callsling-health";
import type { ApiRow, Endpoint } from "../../supabase/functions/_shared/callsling-rows";
import {
  PER_PAGE,
  emptySyncState,
  handleSyncRequest,
  runSync,
  syncColumnsOf,
  syncStateOf,
  type SyncDeps,
  type SyncRequestDeps,
  type SyncResult,
  type SyncState,
} from "../../supabase/functions/_shared/callsling-sync";
import { defined } from "./defined";

const START = Date.parse("2026-10-22T15:00:00Z");

type Rows = Record<string, unknown>[];
type Answer = CallSlingAnswer | "page";

// A date_range or page the sync sent, as the tests name a read.
function textOf(value: unknown): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value === "string" || typeof value === "number") return String(value);
  throw new Error(`Expected a string or a number, got ${JSON.stringify(value)}`);
}

function fakeCallSling(data: Record<string, Rows>, answer: (n: number) => Answer = () => "page") {
  const requests: { at: number; endpoint: string; body: Record<string, unknown> }[] = [];
  let clock = START;
  const answerTo = (endpoint: Endpoint, body: Record<string, unknown>): CallSlingAnswer => {
    requests.push({ at: clock, endpoint, body });
    const instead = answer(requests.length);
    if (instead !== "page") return instead;
    const all = data[`${endpoint} ${textOf(body["date_range"]) ?? ""}`.trim()] ?? [];
    const page = Number(body["page"]);
    const perPage = Number(body["per_page"]);
    const list = {
      "all-calls": "calls",
      "all-text": "text",
      "tracking-numbers": "numbers",
      "all-companies": "companies",
      "all-campaigns": "campaign",
    }[endpoint];
    return {
      kind: "answered",
      status: 200,
      body: JSON.stringify({
        status: "success",
        data: {
          page,
          per_page: perPage,
          total_records: all.length,
          total_pages: Math.max(1, Math.ceil(all.length / perPage)),
          [list]: all.slice((page - 1) * perPage, page * perPage),
        },
        message: "Data fetched successfully",
      }),
    };
  };
  const call: SyncDeps["call"] = (endpoint, body) =>
    new Promise((resolve) => {
      resolve(answerTo(endpoint, body));
    });
  return {
    requests,
    deps: (store: SyncDeps["store"], saved: SyncState[] = []): SyncDeps => ({
      call,
      store,
      save: (state) => {
        saved.push(structuredClone(state));
        return Promise.resolve();
      },
      now: () => clock,
      sleep: (ms) => {
        clock += ms;
        return Promise.resolve();
      },
    }),
    wait: (ms: number) => {
      clock += ms;
    },
  };
}

function fakeStore() {
  const stored: ApiRow[] = [];
  return {
    stored,
    store: (rows: ApiRow[]) => {
      let fresh = 0;
      for (const row of rows) {
        const before = stored
          .filter((v) => v.kind === row.kind && v.callsling_id === row.callsling_id)
          .at(-1);
        if (before?.body === row.body) continue;
        stored.push(row);
        fresh++;
      }
      return Promise.resolve(fresh);
    },
  };
}

const calls = (ids: number[], status = "completed") =>
  ids.map((id) => ({ call_id: id, call_status: status, call_date: "2026-10-22 09:00:00" }));
const texts = (ids: number[]) =>
  ids.map((id) => ({ text_id: id, text_body: "Hi", text_type: "Incoming" }));
const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

const dailyDone = (): SyncState => ({
  ...emptySyncState(),
  dailyReadAt: new Date(START - 3_600_000).toISOString(),
});

describe("a sync run", () => {
  it("reads today's and yesterday's calls and texts, every page, and stores their rows as the sync's", async () => {
    const callsling = fakeCallSling({
      "all-calls today": calls(range(1, PER_PAGE + 5)),
      "all-calls yesterday": calls([900]),
      "all-text today": texts([7]),
      "all-text yesterday": [],
    });
    const { stored, store } = fakeStore();

    const run = await runSync(dailyDone(), callsling.deps(store));

    expect(
      callsling.requests.map((r) => [r.endpoint, r.body["date_range"], r.body["page"]]),
    ).toEqual([
      ["all-calls", "today", 1],
      ["all-calls", "today", 2],
      ["all-calls", "yesterday", 1],
      ["all-text", "today", 1],
      ["all-text", "yesterday", 1],
    ]);
    expect(stored).toHaveLength(PER_PAGE + 7);
    expect(stored.every((row) => row.feed === "sync")).toBe(true);
    expect(stored.filter((row) => row.kind === "text").map((row) => row.callsling_id)).toEqual([
      "7",
    ]);
    expect(run).toMatchObject({
      outcome: "done",
      requests: 5,
      rows: PER_PAGE + 7,
      stored: PER_PAGE + 7,
    });
    expect(run.state.daily).toBeNull();
  });

  it("reads a page that starts with a byte-order mark, and the pages after it", async () => {
    const callsling = fakeCallSling({ "all-calls today": calls(range(1, PER_PAGE + 1)) });
    const deps = callsling.deps(fakeStore().store);
    const call = deps.call;
    deps.call = async (endpoint, body) => {
      const answer = await call(endpoint, body);
      return answer.kind === "answered" ? { ...answer, body: `\uFEFF${answer.body}` } : answer;
    };

    const run = await runSync(dailyDone(), deps);

    expect(run).toMatchObject({ outcome: "done", requests: 5, stored: PER_PAGE + 1 });
  });

  it("makes one request every 10 s, counting from the last request of the run before", async () => {
    const callsling = fakeCallSling({ "all-calls today": calls(range(1, PER_PAGE * 2)) });
    const { store } = fakeStore();
    const first = await runSync(dailyDone(), callsling.deps(store));
    callsling.wait(4_000);

    await runSync(first.state, callsling.deps(store));

    const gaps = callsling.requests
      .slice(1)
      .map((r, i) => r.at - defined(callsling.requests[i]).at);
    // Five requests a run: two pages of today's calls, then one page of each other read.
    expect(gaps).toHaveLength(2 * 5 - 1);
    expect(gaps.every((gap) => gap >= 10_000)).toBe(true);
    expect(gaps[4]).toBe(10_000);
  });

  it("stores nothing again for rows already held, a new version for a changed one, and removes nothing", async () => {
    const data: Record<string, Rows> = { "all-calls today": calls([1, 2, 3], "Recording") };
    const callsling = fakeCallSling(data);
    const { stored, store } = fakeStore();
    const first = await runSync(dailyDone(), callsling.deps(store));
    callsling.wait(15 * 60_000);

    const again = await runSync(first.state, callsling.deps(store));
    expect(again).toMatchObject({ rows: 3, stored: 0 });

    data["all-calls today"] = [...calls([1], "Recording"), ...calls([2], "completed")];
    callsling.wait(15 * 60_000);
    const changed = await runSync(again.state, callsling.deps(store));

    expect(changed).toMatchObject({ rows: 2, stored: 1 });
    expect(
      stored.map((row) => [
        row.callsling_id,
        z.object({ call_status: z.string() }).parse(row.payload).call_status,
      ]),
    ).toEqual([
      ["1", "Recording"],
      ["2", "Recording"],
      ["3", "Recording"],
      ["2", "completed"],
    ]);
  });

  it("once a day also re-reads the last 30 days, and refreshes tracking numbers, companies and campaigns", async () => {
    const callsling = fakeCallSling({
      "all-calls last_30_days": calls([5]),
      "all-text last_30_days": texts([6]),
      "tracking-numbers": [
        { tracking_number_id: 20172946, company_id: 43639, number_status: "Inactive" },
      ],
      "all-companies": [{ company_id: "43639", company_name: "Drainiacz" }],
      "all-campaigns": [{ campaign_id: 13082853, time_zone: "US/Central" }],
    });
    const { stored, store } = fakeStore();

    const first = await runSync(emptySyncState(), callsling.deps(store));
    callsling.wait(15 * 60_000);
    const later = await runSync(first.state, callsling.deps(store));

    const read = (from: number, to?: number) =>
      callsling.requests
        .slice(from, to)
        .map((r) => `${r.endpoint} ${textOf(r.body["date_range"]) ?? ""}`.trim());
    expect(read(0, 9)).toEqual([
      "all-calls today",
      "all-calls yesterday",
      "all-text today",
      "all-text yesterday",
      "all-calls last_30_days",
      "all-text last_30_days",
      "tracking-numbers",
      "all-companies",
      "all-campaigns",
    ]);
    expect(read(9)).toEqual([
      "all-calls today",
      "all-calls yesterday",
      "all-text today",
      "all-text yesterday",
    ]);
    expect(stored.map((row) => row.kind)).toEqual([
      "call",
      "text",
      "tracking_number",
      "company",
      "campaign",
    ]);
    expect(later.state.dailyReadAt).toBe(first.state.dailyReadAt);

    callsling.wait(24 * 3_600_000);
    await runSync(later.state, callsling.deps(store));
    expect(read(13)).toContain("all-calls last_30_days");
  });
});

const DAILY_DATA = (): Record<string, Rows> => ({
  "all-calls last_30_days": calls(range(1, PER_PAGE * 3)),
  "all-companies": [{ company_id: "43639", company_name: "Drainiacz" }],
});
const readOf = (r: { endpoint: string; body: Record<string, unknown> }) =>
  [r.endpoint, textOf(r.body["date_range"]), textOf(r.body["page"])]
    .filter((part) => part !== undefined)
    .join(" ");
const RECENT_READS = [
  "all-calls today 1",
  "all-calls yesterday 1",
  "all-text today 1",
  "all-text yesterday 1",
];

describe("a run's time limit", () => {
  it("stops before the limit; the next run reads today and yesterday, then resumes the daily read where it stopped", async () => {
    const callsling = fakeCallSling(DAILY_DATA());
    const { stored, store } = fakeStore();
    const saved: SyncState[] = [];

    // Room for six requests, 10 s apart.
    const first = await runSync(emptySyncState(), callsling.deps(store, saved), {
      budgetMs: 55_000,
    });
    expect(first).toMatchObject({ outcome: "out-of-time", requests: 6, stored: PER_PAGE * 2 });
    expect(saved.at(-1)).toEqual(first.state);

    callsling.wait(15 * 60_000);
    const second = await runSync(first.state, callsling.deps(store));

    expect(callsling.requests.map(readOf)).toEqual([
      ...RECENT_READS,
      "all-calls last_30_days 1",
      "all-calls last_30_days 2",
      ...RECENT_READS,
      "all-calls last_30_days 3",
      "all-text last_30_days 1",
      "tracking-numbers 1",
      "all-companies 1",
      "all-campaigns 1",
    ]);
    expect(second).toMatchObject({ outcome: "done", stored: PER_PAGE + 1 });
    expect(second.state).toMatchObject({ daily: null, dailyReadAt: first.state.daily?.plannedAt });
    expect(stored).toHaveLength(PER_PAGE * 3 + 1);
  });

  it("resumes today's and yesterday's reads where a run stopped, so a busy day's last page, the texts and the daily read all come", async () => {
    // Ten pages of today's calls: more than a run has room for.
    const callsling = fakeCallSling({
      ...DAILY_DATA(),
      "all-calls today": calls(range(1, PER_PAGE * 9 + 5)),
      "all-calls yesterday": calls([2000]),
      "all-text today": texts([7]),
      "all-text yesterday": texts([8]),
    });
    const { stored, store } = fakeStore();

    const runs = [];
    let state = emptySyncState();
    for (let n = 0; n < 3; n++) {
      const run = await runSync(state, callsling.deps(store));
      runs.push(run.outcome);
      state = run.state;
      callsling.wait(15 * 60_000);
    }

    const todays = (from: number, to: number) =>
      range(from, to - from + 1).map((page) => `all-calls today ${String(page)}`);
    expect(callsling.requests.map(readOf)).toEqual([
      ...todays(1, 9),
      "all-calls last_30_days 1",
      "all-calls last_30_days 2",
      "all-calls last_30_days 3",
      "all-text last_30_days 1",
      "tracking-numbers 1",
      "all-companies 1",
      "all-campaigns 1",
      "all-calls today 10",
      "all-calls yesterday 1",
      "all-text today 1",
      "all-text yesterday 1",
    ]);
    expect(runs).toEqual(["out-of-time", "out-of-time", "done"]);
    const held = new Set(stored.map((row) => `${row.kind} ${String(row.callsling_id)}`));
    expect(range(1, PER_PAGE * 9 + 5).every((id) => held.has(`call ${String(id)}`))).toBe(true);
    expect(["call 2000", "text 7", "text 8"].every((row) => held.has(row))).toBe(true);
    expect(state).toMatchObject({ recent: null, daily: null });
  });

  it("gives the daily read the next run's first turn when today's and yesterday's reads fill a run", async () => {
    // Nine pages in all, just what a run has room for.
    const callsling = fakeCallSling({
      ...DAILY_DATA(),
      "all-calls today": calls(range(1, PER_PAGE * 5 + 1)),
      "all-calls yesterday": calls([2000]),
      "all-text today": texts([7]),
      "all-text yesterday": texts([8]),
    });
    const { store } = fakeStore();

    const first = await runSync(emptySyncState(), callsling.deps(store));
    callsling.wait(15 * 60_000);
    const second = await runSync(first.state, callsling.deps(store));

    expect(callsling.requests.map(readOf)).toEqual([
      ...range(1, 6).map((page) => `all-calls today ${String(page)}`),
      "all-calls yesterday 1",
      "all-text today 1",
      "all-text yesterday 1",
      "all-calls last_30_days 1",
      "all-calls last_30_days 2",
      "all-calls last_30_days 3",
      "all-text last_30_days 1",
      "tracking-numbers 1",
      "all-companies 1",
      "all-campaigns 1",
      "all-calls today 1",
      "all-calls today 2",
    ]);
    expect(second.outcome).toBe("out-of-time");
    expect(second.state).toMatchObject({
      daily: null,
      dailyFirst: false,
      recent: { next: { read: 0, page: 3 } },
    });
  });

  it("misses nothing when the daily read resumes after CallSling's newest calls have pushed the pages down", async () => {
    const data = DAILY_DATA();
    data["all-calls last_30_days"] = calls(range(1, PER_PAGE * 2)).reverse();
    const callsling = fakeCallSling(data);
    const { stored, store } = fakeStore();
    const first = await runSync(emptySyncState(), callsling.deps(store), { budgetMs: 45_000 });
    expect(first.state.daily?.next).toEqual({ read: 0, page: 2 });

    data["all-calls last_30_days"] = [
      ...calls(range(PER_PAGE * 2 + 1, 50)).reverse(),
      ...(data["all-calls last_30_days"] ?? []),
    ];
    callsling.wait(24 * 3_600_000);
    await runSync(first.state, callsling.deps(store));

    const held = new Set(stored.filter((r) => r.kind === "call").map((r) => r.callsling_id));
    expect(range(1, PER_PAGE * 2).every((id) => held.has(String(id)))).toBe(true);
  });
});

const rateLimited = (code: number, message: string): CallSlingAnswer => ({
  kind: "answered",
  status: 200,
  body: JSON.stringify({ status: "error", error: { code, message } }),
});

describe("when CallSling rate-limits the sync", () => {
  it.each([
    [1013, "Rate limit exceeded. Please try again later."],
    [1014, "Rate limit exceeded. Please try after 10 minutes."],
  ])(
    "stops at code %i, makes no request for 10 minutes, then resumes at the same page",
    async (code, message) => {
      // The sixth request is the daily read's second page.
      const callsling = fakeCallSling(DAILY_DATA(), (n) =>
        n === 6 ? rateLimited(code, message) : "page",
      );
      const { stored, store } = fakeStore();

      const stopped = await runSync(emptySyncState(), callsling.deps(store));
      expect(stopped).toMatchObject({ outcome: "rate-limited", requests: 6, stored: PER_PAGE });
      expect(stopped.message).toContain(message);

      callsling.wait(5 * 60_000);
      const early = await runSync(stopped.state, callsling.deps(store));
      expect(early).toMatchObject({ outcome: "waiting", requests: 0 });
      expect(callsling.requests).toHaveLength(6);

      callsling.wait(10 * 60_000);
      const resumed = await runSync(early.state, callsling.deps(store));
      expect(callsling.requests.slice(6, 11).map(readOf)).toEqual([
        ...RECENT_READS,
        "all-calls last_30_days 2",
      ]);
      expect(resumed.outcome).toBe("out-of-time");
      expect(stored).toHaveLength(PER_PAGE * 3 + 1);
    },
  );

  it("doesn't wait out a pause that has passed when the run begins", async () => {
    const callsling = fakeCallSling({});
    const state = { ...dailyDone(), pausedUntil: new Date(START - 1).toISOString() };

    const run = await runSync(state, callsling.deps(fakeStore().store));

    expect(run).toMatchObject({ outcome: "done", requests: 4 });
    expect(run.state.pausedUntil).toBeNull();
  });

  it("takes a rate-limit code at the top of CallSling's answer too", async () => {
    const callsling = fakeCallSling({}, () => ({
      kind: "answered",
      status: 429,
      body: JSON.stringify({ code: 1013, message: "Rate limit exceeded. Please try again later." }),
    }));

    const run = await runSync(dailyDone(), callsling.deps(fakeStore().store));

    expect(run).toMatchObject({ outcome: "rate-limited", requests: 1 });
  });
});

describe("when a request fails", () => {
  it.each<[string, CallSlingAnswer, string]>([
    [
      "our server doesn't answer",
      { kind: "no-relay", reason: "Our server didn't answer: timed out" },
      "Our server didn't answer: timed out",
    ],
    [
      "the relay refuses the app",
      { kind: "refused", status: 401, reason: "Missing or wrong relay secret" },
      "Our server's relay refused the app (HTTP 401): Missing or wrong relay secret",
    ],
    [
      "our server can't reach CallSling",
      { kind: "unreachable", reason: "connection refused" },
      "Our server couldn't reach CallSling: connection refused",
    ],
    [
      "CallSling refuses our server's address",
      {
        kind: "answered",
        status: 403,
        body: JSON.stringify({ status: "error", message: "Your server IP is not authorized" }),
      },
      "CallSling answered 403: Your server IP is not authorized",
    ],
    [
      "CallSling refuses the key",
      {
        kind: "answered",
        status: 401,
        body: JSON.stringify({
          status: "error",
          error: { code: 1001, message: "HTTP Token: Access denied" },
        }),
      },
      "CallSling answered 401: HTTP Token: Access denied",
    ],
    [
      "CallSling answers with something that isn't a page",
      { kind: "answered", status: 200, body: "<html>maintenance</html>" },
      "CallSling answered 200, but all-calls last_30_days page 2 isn't JSON",
    ],
  ])(
    "stops when %s, says why, and the next run retries the same page",
    async (_, failure, message) => {
      const callsling = fakeCallSling(DAILY_DATA(), (n) => (n === 6 ? failure : "page"));
      const { stored, store } = fakeStore();

      const failed = await runSync(emptySyncState(), callsling.deps(store));
      expect(failed).toMatchObject({ outcome: "failed", requests: 6, message });

      callsling.wait(15 * 60_000);
      await runSync(failed.state, callsling.deps(store));
      expect(callsling.requests.slice(6, 11).map(readOf)).toEqual([
        ...RECENT_READS,
        "all-calls last_30_days 2",
      ]);
      expect(stored).toHaveLength(PER_PAGE * 3 + 1);
    },
  );

  it("doesn't let a daily read that keeps failing hold up today's and yesterday's", async () => {
    const callsling = fakeCallSling({ ...DAILY_DATA(), "all-text today": texts([7]) }, (n) =>
      n % 5 === 0 ? { kind: "unreachable", reason: "connection reset" } : "page",
    );
    const { stored, store } = fakeStore();

    let state = emptySyncState();
    for (let run = 0; run < 3; run++) {
      const failed = await runSync(state, callsling.deps(store));
      expect(failed.outcome).toBe("failed");
      state = failed.state;
      callsling.wait(15 * 60_000);
    }

    expect(callsling.requests.map(readOf)).toEqual(
      [1, 2, 3].flatMap(() => [...RECENT_READS, "all-calls last_30_days 1"]),
    );
    expect(stored.map((row) => row.callsling_id)).toEqual(["7"]);
  });

  it("stops when a page can't be stored, and the next run reads it again", async () => {
    const callsling = fakeCallSling({ "all-calls today": calls([1]) });
    let down = true;
    const { stored, store } = fakeStore();
    const flaky: SyncDeps["store"] = async (rows) => {
      if (down) throw new Error("connection reset");
      return store(rows);
    };

    const failed = await runSync(dailyDone(), callsling.deps(flaky));
    expect(failed).toMatchObject({
      outcome: "failed",
      message: "all-calls today page 1 wasn't stored: connection reset",
    });

    down = false;
    callsling.wait(15 * 60_000);
    await runSync(failed.state, callsling.deps(flaky));
    expect(stored.map((row) => row.callsling_id)).toEqual(["1"]);
  });
});

describe("the sync function", () => {
  const RELAY_SECRET = "relay-secret-0123456789abcdef";
  const API_KEY = "CS-ABCDEFGHIJKLMNOP12";
  const post = (body: unknown) =>
    new Request("https://example.supabase.co/functions/v1/callsling-sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });

  function fakeDatabase(
    call: SyncDeps["call"],
    { tickets = ["ticket-1"], held = false, state = dailyDone() } = {},
  ) {
    const open = new Set(tickets);
    const recorded: { state: SyncState; result: SyncResult }[] = [];
    const health: HealthResult[][] = [];
    let clock = START;
    const deps: SyncRequestDeps = {
      redeem: (ticket) => Promise.resolve(open.delete(ticket)),
      record: (results) => {
        health.push(results);
        return Promise.resolve();
      },
      signatureKeySet: () => true,
      claim: () => Promise.resolve(held ? null : state),
      relay: () => ({ call, secrets: [API_KEY, RELAY_SECRET] }),
      store: fakeStore().store,
      save: () => Promise.resolve(),
      finish: (finished, result) => {
        recorded.push({ state: finished, result });
        return Promise.resolve();
      },
      now: () => clock,
      sleep: (ms) => {
        clock += ms;
        return Promise.resolve();
      },
    };
    const statuses = () => Object.fromEntries(health.flat().map((r) => [r.key, r.status] as const));
    return { deps, recorded, health, statuses };
  }

  it("runs on a ticket the timer issued, and records the run's result", async () => {
    const { deps, recorded } = fakeDatabase(
      fakeCallSling({ "all-calls today": calls([1]) }).deps(fakeStore().store).call,
    );

    const response = await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      outcome: "done",
      requests: 4,
      rows: 1,
      stored: 1,
    });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]?.result).toMatchObject({
      outcome: "done",
      startedAt: new Date(START).toISOString(),
      message: "Read 4 pages: 1 rows, 1 new or changed.",
    });
    expect(recorded[0]?.state.daily).toBeNull();
  });

  it.each([
    ["no ticket", {}],
    ["a ticket the timer didn't issue", { ticket: "made-up" }],
  ])("refuses a request with %s, asking CallSling nothing", async (_, body) => {
    const callsling = fakeCallSling({});
    const { deps, recorded } = fakeDatabase(callsling.deps(fakeStore().store).call);

    const response = await handleSyncRequest(post(body), deps);

    expect(response.status).toBe(401);
    expect(callsling.requests).toEqual([]);
    expect(recorded).toEqual([]);
  });

  it("takes each ticket once", async () => {
    const { deps } = fakeDatabase(fakeCallSling({}).deps(fakeStore().store).call);
    await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

    expect((await handleSyncRequest(post({ ticket: "ticket-1" }), deps)).status).toBe(401);
  });

  it("leaves a run that is already going alone", async () => {
    const callsling = fakeCallSling({});
    const { deps, recorded } = fakeDatabase(callsling.deps(fakeStore().store).call, { held: true });

    const response = await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

    expect(response.status).toBe(409);
    expect(callsling.requests).toEqual([]);
    expect(recorded).toEqual([]);
  });

  it("records a missing relay or key as the run's failure", async () => {
    const { deps, recorded } = fakeDatabase(fakeCallSling({}).deps(fakeStore().store).call);
    deps.relay = () => ({
      missing: "No API key set in Lovable yet (secret CALLSLING_API_KEY)",
      link: "api-key",
    });

    await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

    expect(recorded[0]?.result).toMatchObject({
      outcome: "failed",
      requests: 0,
      message: "No API key set in Lovable yet (secret CALLSLING_API_KEY)",
    });
  });

  it("keeps the progress a run saved when it breaks off unexpectedly", async () => {
    const { deps, recorded } = fakeDatabase(
      fakeCallSling(DAILY_DATA()).deps(fakeStore().store).call,
      { state: emptySyncState() },
    );
    let saves = 0;
    deps.save = () =>
      ++saves === 6 ? Promise.reject(new Error("the database went away")) : Promise.resolve();

    await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

    expect(recorded[0]?.result).toMatchObject({
      outcome: "failed",
      message: "the database went away",
    });
    expect(recorded[0]?.state.daily?.next).toEqual({ read: 0, page: 2 });
  });

  describe("when the database stops answering", () => {
    // The platform ends an edge function at 150 s (Supabase's lowest plan).
    const PLATFORM_LIMIT_MS = 150_000;
    const never = () => new Promise<never>(() => undefined);

    function heldUp() {
      vi.useFakeTimers({ now: START });
      const db = fakeDatabase(
        fakeCallSling({ "all-calls today": calls([1]) }).deps(fakeStore().store).call,
      );
      db.deps.now = () => Date.now();
      db.deps.store = never;
      return db;
    }
    afterEach(() => {
      vi.useRealTimers();
    });

    it("ends the run inside the time limit, and records why", async () => {
      const { deps, recorded } = heldUp();

      const answered = handleSyncRequest(post({ ticket: "ticket-1" }), deps);
      await vi.advanceTimersByTimeAsync(PLATFORM_LIMIT_MS);

      expect(recorded[0]?.result).toMatchObject({
        outcome: "failed",
        message:
          "all-calls today page 1 wasn't stored: the database didn't answer within the run's time limit",
      });
      expect((await answered).status).toBe(200);
    });

    it("answers inside the time limit even when the run's result can't be recorded", async () => {
      const { deps } = heldUp();
      deps.finish = never;

      let response: Response | undefined;
      void handleSyncRequest(post({ ticket: "ticket-1" }), deps).then((r) => (response = r));
      await vi.advanceTimersByTimeAsync(PLATFORM_LIMIT_MS);

      expect(response?.status).toBe(500);
      expect(await response?.json()).toEqual({
        error:
          "The run's result wasn't recorded: the database didn't answer within the run's time limit",
      });
    });
  });

  it("never records the API key or the relay secret, even when an answer echoes them", async () => {
    const echo: SyncDeps["call"] = () =>
      Promise.resolve({
        kind: "answered",
        status: 401,
        body: JSON.stringify({
          status: "error",
          message: `Bad token ${API_KEY} via ${RELAY_SECRET}`,
        }),
      });
    const { deps, recorded } = fakeDatabase(echo);

    const response = await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

    const message = defined(recorded[0]).result.message;
    expect(message).toContain("Bad token");
    expect(message).not.toContain(API_KEY);
    expect(message).not.toContain(RELAY_SECRET);
    expect(JSON.stringify(await response.json())).not.toContain(API_KEY);
  });

  describe("records Health", () => {
    it("marks the whole chain OK from a run's answers, and the signature key set", async () => {
      const { deps, health, statuses } = fakeDatabase(
        fakeCallSling({ "all-calls today": calls([1]) }).deps(fakeStore().store).call,
      );

      await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

      expect(health).toHaveLength(1);
      expect(statuses()).toEqual({
        server: "ok",
        "relay-secret": "ok",
        allowlist: "ok",
        "api-key": "ok",
        "rate-limit": "ok",
        "signature-key": "ok",
      });
    });

    it("records the chain from the run's last answer", async () => {
      const callsling = fakeCallSling({}, (n) =>
        n === 2
          ? {
              kind: "answered",
              status: 403,
              body: JSON.stringify({
                status: "error",
                message: "Your server IP is not authorized",
              }),
            }
          : "page",
      );
      const { deps, statuses, health } = fakeDatabase(callsling.deps(fakeStore().store).call);

      await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

      expect(statuses()).toMatchObject({
        server: "ok",
        "relay-secret": "ok",
        allowlist: "failed",
        "api-key": "not-reached",
        "rate-limit": "not-reached",
      });
      expect(health.flat().find((r) => r.key === "allowlist")?.message).toBe(
        "CallSling answered 403: Your server IP is not authorized",
      );
    });

    it("marks the rate limit amber with when the sync resumes, when CallSling pauses it", async () => {
      const callsling = fakeCallSling({}, (n) =>
        n === 1 ? rateLimited(1014, "Rate limit exceeded. Please try after 10 minutes.") : "page",
      );
      const { deps, health } = fakeDatabase(callsling.deps(fakeStore().store).call);

      await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

      expect(health.flat().find((r) => r.key === "rate-limit")).toMatchObject({
        status: "warn",
        retry_at: new Date(START + 10 * 60_000).toISOString(),
      });
    });

    it("records only the rate limit while CallSling's pause is still in force", async () => {
      const pausedUntil = new Date(START + 5 * 60_000).toISOString();
      const callsling = fakeCallSling({});
      const { deps, health } = fakeDatabase(callsling.deps(fakeStore().store).call, {
        state: { ...dailyDone(), pausedUntil },
      });

      await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

      expect(callsling.requests).toEqual([]);
      expect(health.flat().filter((r) => r.key !== "signature-key")).toEqual([
        {
          system: "callsling",
          key: "rate-limit",
          status: "warn",
          message: `CallSling's rate limit: waiting until ${pausedUntil} to resume.`,
          retry_at: pausedUntil,
        },
      ]);
    });

    it("fails the API key row, and checks nothing before it, when no key is set in Lovable", async () => {
      const { deps, statuses } = fakeDatabase(fakeCallSling({}).deps(fakeStore().store).call);
      deps.relay = () => ({
        missing: "No API key set in Lovable yet (secret CALLSLING_API_KEY)",
        link: "api-key",
      });

      await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

      expect(statuses()).toEqual({
        "api-key": "failed",
        "rate-limit": "not-reached",
        "signature-key": "ok",
      });
    });

    it("fails the relay secret when the relay isn't set up in Lovable", async () => {
      const { deps, statuses } = fakeDatabase(fakeCallSling({}).deps(fakeStore().store).call);
      deps.relay = () => ({
        missing: "No relay set up in Lovable yet (secret CALLSLING_RELAY_URL)",
        link: "relay-secret",
      });

      await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

      expect(statuses()).toMatchObject({ server: "not-reached", "relay-secret": "failed" });
    });

    it("fails the signature key row when no signature key is set in Lovable", async () => {
      const { deps, health } = fakeDatabase(fakeCallSling({}).deps(fakeStore().store).call);
      deps.signatureKeySet = () => false;

      await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

      expect(health.flat().find((r) => r.key === "signature-key")).toEqual({
        system: "callsling",
        key: "signature-key",
        status: "failed",
        message:
          "No signature key set in Lovable (secret CALLSLING_SIGNATURE_KEY), so every delivery is refused.",
      });
    });

    it("keeps the run's result when Health can't be recorded", async () => {
      const { deps, recorded } = fakeDatabase(fakeCallSling({}).deps(fakeStore().store).call);
      deps.record = () => Promise.reject(new Error("Health is unreachable"));

      const response = await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

      expect(response.status).toBe(200);
      expect(recorded[0]?.result.outcome).toBe("done");
    });

    it("never records the API key or the relay secret in Health", async () => {
      const echo: SyncDeps["call"] = () =>
        Promise.resolve({
          kind: "refused",
          status: 401,
          reason: `Wrong secret ${RELAY_SECRET} for ${API_KEY}`,
        });
      const { deps, health } = fakeDatabase(echo);

      const response = await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

      const text = JSON.stringify(health) + JSON.stringify(await response.json());
      expect(text).toContain("Wrong secret");
      expect(text).not.toContain(API_KEY);
      expect(text).not.toContain(RELAY_SECRET);
    });
  });
});

describe("the sync's saved state", () => {
  // callsling_sync keeps the cycles as jsonb, so they come back as parsed JSON.
  const keptAndReadBack = (state: SyncState) =>
    syncStateOf(
      z.record(z.string(), z.unknown()).parse(JSON.parse(JSON.stringify(syncColumnsOf(state)))),
    );

  it("reads back the state a run stopped part way through saved", async () => {
    const callsling = fakeCallSling(DAILY_DATA());
    const { store } = fakeStore();
    const run = await runSync(emptySyncState(), callsling.deps(store), { budgetMs: 55_000 });
    expect(run.state.daily?.reads.length).toBeGreaterThan(0);

    expect(keptAndReadBack(run.state)).toEqual(run.state);
    expect(keptAndReadBack(emptySyncState())).toEqual(emptySyncState());
  });

  it("refuses a saved cycle it didn't write", () => {
    const columns = { ...syncColumnsOf(emptySyncState()), daily_cycle: { plannedAt: "x" } };
    expect(() => syncStateOf(columns)).toThrow("The sync's saved cycle isn't one it wrote");
    const read = { endpoint: "all-everything", body: {} };
    const cycle = { plannedAt: "x", reads: [read], next: { read: 0, page: 1 } };
    expect(() => syncStateOf({ ...columns, daily_cycle: cycle })).toThrow(
      "The sync's saved cycle has a read it didn't write",
    );
    expect(() => syncStateOf({ ...columns, daily_cycle: null, daily_first: "no" })).toThrow(
      "The database sent daily_first as string",
    );
  });
});
