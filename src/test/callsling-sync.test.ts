// @vitest-environment node
import { describe, expect, it } from "vitest";

import type { CallSlingAnswer } from "../../supabase/functions/_shared/callsling-api";
import type { ApiRow } from "../../supabase/functions/_shared/callsling-rows";
import {
  PER_PAGE,
  emptySyncState,
  handleSyncRequest,
  runSync,
  type SyncDeps,
  type SyncRequestDeps,
  type SyncResult,
  type SyncState,
} from "../../supabase/functions/_shared/callsling-sync";

const START = Date.parse("2026-10-22T15:00:00Z");

type Rows = Record<string, unknown>[];
type Answer = CallSlingAnswer | "page";

// A fake CallSling behind a fake relay: made-up rows per endpoint and date range, served a page at
// a time as CallSling pages them. Each request is recorded with the fake clock's time. `answer`
// can stand in for CallSling on a given request (1-based).
function fakeCallSling(data: Record<string, Rows>, answer: (n: number) => Answer = () => "page") {
  const requests: { at: number; endpoint: string; body: Record<string, unknown> }[] = [];
  let clock = START;
  const call: SyncDeps["call"] = async (endpoint, body) => {
    const sent = body as Record<string, unknown>;
    requests.push({ at: clock, endpoint, body: sent });
    const instead = answer(requests.length);
    if (instead !== "page") return instead;
    const all = data[`${endpoint} ${sent["date_range"] ?? ""}`.trim()] ?? [];
    const page = Number(sent["page"]);
    const perPage = Number(sent["per_page"]);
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
  return {
    requests,
    deps: (store: SyncDeps["store"], saved: SyncState[] = []): SyncDeps => ({
      call,
      store,
      save: async (state) => {
        saved.push(structuredClone(state));
      },
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    }),
    // Lets time pass between runs.
    wait: (ms: number) => {
      clock += ms;
    },
  };
}

// Stores as store_callsling_api_rows does: a row is kept unless the version of the same kind and
// ID read before it says the same.
function fakeStore() {
  const stored: ApiRow[] = [];
  return {
    stored,
    store: async (rows: ApiRow[]) => {
      let fresh = 0;
      for (const row of rows) {
        const before = stored
          .filter((v) => v.kind === row.kind && v.callsling_id === row.callsling_id)
          .at(-1);
        if (before && JSON.stringify(before.payload) === JSON.stringify(row.payload)) continue;
        stored.push(row);
        fresh++;
      }
      return fresh;
    },
  };
}

const calls = (ids: number[], status = "completed") =>
  ids.map((id) => ({ call_id: id, call_status: status, call_date: "2026-10-22 09:00:00" }));
const texts = (ids: number[]) =>
  ids.map((id) => ({ text_id: id, text_body: "Hi", text_type: "Incoming" }));
const range = (from: number, count: number) => Array.from({ length: count }, (_, i) => from + i);

// A state whose daily read is done, so a run reads only today and yesterday.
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
    expect(run.state.cycle).toBeNull();
  });

  it("makes one request every 10 s, counting from the last request of the run before", async () => {
    const callsling = fakeCallSling({ "all-calls today": calls(range(1, PER_PAGE * 2)) });
    const { store } = fakeStore();
    const first = await runSync(dailyDone(), callsling.deps(store));
    callsling.wait(4_000);

    await runSync(first.state, callsling.deps(store));

    const gaps = callsling.requests.slice(1).map((r, i) => r.at - callsling.requests[i]!.at);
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

    // CallSling finishes call 2's recording, and drops call 3.
    data["all-calls today"] = [...calls([1], "Recording"), ...calls([2], "completed")];
    callsling.wait(15 * 60_000);
    const changed = await runSync(again.state, callsling.deps(store));

    expect(changed).toMatchObject({ rows: 2, stored: 1 });
    expect(
      stored.map((row) => [row.callsling_id, (row.payload as { call_status: string }).call_status]),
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
        .map((r) => `${r.endpoint} ${r.body["date_range"] ?? ""}`.trim());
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
    // The same day's next run reads only today and yesterday.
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

    // The next UTC day's first run reads them again.
    callsling.wait(24 * 3_600_000);
    await runSync(later.state, callsling.deps(store));
    expect(read(13)).toContain("all-calls last_30_days");
  });
});

describe("a run's time limit", () => {
  it("stops before the limit, and the next run resumes where it stopped, then reads anew", async () => {
    const callsling = fakeCallSling({
      "all-calls today": calls(range(1, PER_PAGE * 3)),
      "all-text yesterday": texts([7]),
    });
    const { stored, store } = fakeStore();
    const saved: SyncState[] = [];

    // Room for three requests, 10 s apart.
    const first = await runSync(dailyDone(), callsling.deps(store, saved), { budgetMs: 25_000 });
    expect(first).toMatchObject({ outcome: "out-of-time", requests: 3, stored: PER_PAGE * 3 });
    // Kept after each page, so a run the platform cuts off resumes from its last page too.
    expect(saved.at(-1)).toEqual(first.state);

    callsling.wait(15 * 60_000);
    const second = await runSync(first.state, callsling.deps(store), { budgetMs: 65_000 });

    const read = callsling.requests.map(
      (r) => `${r.endpoint} ${r.body["date_range"]} ${r.body["page"]}`,
    );
    expect(read).toEqual([
      "all-calls today 1",
      "all-calls today 2",
      "all-calls today 3",
      // The second run: the rest of the first run's reads...
      "all-calls yesterday 1",
      "all-text today 1",
      "all-text yesterday 1",
      // ...then today and yesterday again.
      "all-calls today 1",
      "all-calls today 2",
      "all-calls today 3",
      "all-calls yesterday 1",
    ]);
    expect(second).toMatchObject({ outcome: "out-of-time", stored: 1 });
    expect(stored).toHaveLength(PER_PAGE * 3 + 1);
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
      const callsling = fakeCallSling({ "all-calls today": calls(range(1, PER_PAGE * 2)) }, (n) =>
        n === 2 ? rateLimited(code, message) : "page",
      );
      const { stored, store } = fakeStore();

      const stopped = await runSync(dailyDone(), callsling.deps(store));
      expect(stopped).toMatchObject({ outcome: "rate-limited", requests: 2, stored: PER_PAGE });
      expect(stopped.message).toContain(message);

      callsling.wait(5 * 60_000);
      const early = await runSync(stopped.state, callsling.deps(store));
      expect(early).toMatchObject({ outcome: "waiting", requests: 0 });
      expect(callsling.requests).toHaveLength(2);

      callsling.wait(10 * 60_000);
      const resumed = await runSync(early.state, callsling.deps(store));
      expect(
        callsling.requests.slice(2, 4).map((r) => [r.body["date_range"], r.body["page"]]),
      ).toEqual([
        ["today", 2],
        ["yesterday", 1],
      ]);
      expect(resumed.outcome).toBe("done");
      expect(stored).toHaveLength(PER_PAGE * 2);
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
      "CallSling answered 200, but all-calls page 2 isn't JSON",
    ],
  ])(
    "stops when %s, says why, and the next run retries the same page",
    async (_, failure, message) => {
      const callsling = fakeCallSling({ "all-calls today": calls(range(1, PER_PAGE * 2)) }, (n) =>
        n === 2 ? failure : "page",
      );
      const { stored, store } = fakeStore();

      const failed = await runSync(dailyDone(), callsling.deps(store));
      expect(failed).toMatchObject({ outcome: "failed", requests: 2, message });

      callsling.wait(15 * 60_000);
      await runSync(failed.state, callsling.deps(store));
      expect(callsling.requests[2]?.body).toMatchObject({ date_range: "today", page: 2 });
      expect(stored).toHaveLength(PER_PAGE * 2);
    },
  );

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
      message: "all-calls page 1 wasn't stored: connection reset",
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

  // The database's side: one-time tickets the timer issues, the state row and its lease.
  function fakeDatabase(call: SyncDeps["call"], { tickets = ["ticket-1"], held = false } = {}) {
    const open = new Set(tickets);
    const recorded: { state: SyncState; result: SyncResult }[] = [];
    let clock = START;
    const deps: SyncRequestDeps = {
      redeem: async (ticket) => open.delete(ticket),
      claim: async () => (held ? null : dailyDone()),
      relay: () => ({ call, secrets: [API_KEY, RELAY_SECRET] }),
      store: fakeStore().store,
      save: async () => {},
      finish: async (state, result) => {
        recorded.push({ state, result });
      },
      now: () => clock,
      sleep: async (ms) => {
        clock += ms;
      },
    };
    return { deps, recorded };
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
    expect(recorded[0]!.result).toMatchObject({
      outcome: "done",
      startedAt: new Date(START).toISOString(),
      message: "Read 4 pages: 1 rows, 1 new or changed.",
    });
    expect(recorded[0]!.state.cycle).toBeNull();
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
    deps.relay = () => ({ missing: "No API key set in Lovable yet (secret CALLSLING_API_KEY)" });

    await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

    expect(recorded[0]!.result).toMatchObject({
      outcome: "failed",
      requests: 0,
      message: "No API key set in Lovable yet (secret CALLSLING_API_KEY)",
    });
  });

  it("keeps the progress a run saved when it breaks off unexpectedly", async () => {
    const { deps, recorded } = fakeDatabase(
      fakeCallSling({ "all-calls today": calls(range(1, PER_PAGE * 2)) }).deps(fakeStore().store)
        .call,
    );
    let saves = 0;
    deps.save = async () => {
      if (++saves === 2) throw new Error("the database went away");
    };

    await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

    expect(recorded[0]!.result).toMatchObject({
      outcome: "failed",
      message: "the database went away",
    });
    expect(recorded[0]!.state.cycle?.next).toEqual({ read: 0, page: 2 });
  });

  it("never records the API key or the relay secret, even when an answer echoes them", async () => {
    const echo: SyncDeps["call"] = async () => ({
      kind: "answered",
      status: 401,
      body: JSON.stringify({
        status: "error",
        message: `Bad token ${API_KEY} via ${RELAY_SECRET}`,
      }),
    });
    const { deps, recorded } = fakeDatabase(echo);

    const response = await handleSyncRequest(post({ ticket: "ticket-1" }), deps);

    const message = recorded[0]!.result.message;
    expect(message).toContain("Bad token");
    expect(message).not.toContain(API_KEY);
    expect(message).not.toContain(RELAY_SECRET);
    expect(JSON.stringify(await response.json())).not.toContain(API_KEY);
  });
});
