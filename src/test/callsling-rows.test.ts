// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  MAX_PAGES,
  handleHistoryLoad,
  rowsOfPage,
  type ApiRow,
} from "../../supabase/functions/_shared/callsling-rows";
import { parse } from "../../supabase/functions/_shared/callsling-api";

// Pages in the shape of the history copy's (#65), with made-up rows.
function page(list: string, rows: unknown[]) {
  return JSON.stringify({
    status: "success",
    data: { page: 1, per_page: 100, total_records: rows.length, total_pages: 1, [list]: rows },
    message: "Data fetched successfully",
  });
}
const calls = page("calls", [
  { call_id: 1, call_status: "Missed", call_date: "2026-10-17 11:30:44", tracking_number_id: 222 },
  {
    call_id: 2,
    call_status: "completed",
    call_date: "2026-10-17 12:00:00",
    tracking_number_id: 222,
  },
]);
const texts = page("text", [{ text_id: "9", text_body: "Hi", text_type: "Incoming" }]);
const READ_AT = "2026-10-20T18:08:49Z";

describe("rowsOfPage", () => {
  it("keeps each row as CallSling sent it, with its kind, ID, feed and when it was read", () => {
    const read = rowsOfPage({
      endpoint: "all-calls",
      page: parse(calls),
      readAt: READ_AT,
      feed: "history",
    });

    expect(read).toEqual({
      rows: [
        expect.objectContaining({
          kind: "call",
          callsling_id: "1",
          feed: "history",
          read_at: READ_AT,
        }),
        expect.objectContaining({ kind: "call", callsling_id: "2" }),
      ],
    });
    const first = (read as { rows: ApiRow[] }).rows[0]!;
    expect(JSON.parse(first.body)).toEqual(first.payload);
    expect(first.body).toBe(
      '{"call_id":1,"call_status":"Missed","call_date":"2026-10-17 11:30:44","tracking_number_id":222}',
    );
  });

  it.each([
    ["tracking-numbers", "numbers", "tracking_number_id", "tracking_number"],
    ["all-companies", "companies", "company_id", "company"],
    ["all-campaigns", "campaign", "campaign_id", "campaign"],
    ["all-text", "text", "text_id", "text"],
  ] as const)("reads %s's rows", (endpoint, list, id, kind) => {
    const read = rowsOfPage({
      endpoint,
      page: parse(page(list, [{ [id]: "77" }])),
      readAt: READ_AT,
      feed: "sync",
    });

    expect(read).toEqual({
      rows: [expect.objectContaining({ kind, callsling_id: "77", feed: "sync" })],
    });
  });

  it("keeps a NUL character in the body, and puts U+FFFD in its place in the payload", () => {
    // Postgres's jsonb can't hold a NUL; one text of the history copy has one.
    const read = rowsOfPage({
      endpoint: "all-text",
      page: parse(page("text", [{ text_id: "9", text_body: "Sandman\u0000" }])),
      readAt: READ_AT,
      feed: "history",
    }) as { rows: ApiRow[] };

    expect(read.rows[0]!.body).toBe('{"text_id":"9","text_body":"Sandman\\u0000"}');
    expect(read.rows[0]!.payload).toEqual({ text_id: "9", text_body: "Sandman\uFFFD" });
  });

  it("keeps a row that carries no ID", () => {
    const read = rowsOfPage({
      endpoint: "all-calls",
      page: parse(page("calls", [{ call_status: "completed" }, "odd"])),
      readAt: READ_AT,
      feed: "history",
    });

    expect(read).toEqual({
      rows: [
        expect.objectContaining({ callsling_id: null, payload: { call_status: "completed" } }),
        expect.objectContaining({ callsling_id: null, payload: "odd" }),
      ],
    });
  });

  it.each([
    ["not JSON", "<html>", "isn't JSON"],
    ["a failure", JSON.stringify({ code: 1001, message: "HTTP Token: Access denied" }), "success"],
    ["the wrong list", page("text", []), "data.calls"],
  ])("refuses a page that is %s", (_, body, problem) => {
    const read = rowsOfPage({
      endpoint: "all-calls",
      page: parse(body),
      readAt: READ_AT,
      feed: "history",
    });

    expect(read).toEqual({ problem: expect.stringContaining(problem) });
  });
});

describe("loading the history copy", () => {
  // Stores as store_callsling_api_rows does, for one feed: a row the same read already holds isn't
  // stored again.
  function fakeStore() {
    const stored: ApiRow[] = [];
    const same = (a: ApiRow, b: ApiRow) =>
      a.kind === b.kind &&
      a.callsling_id === b.callsling_id &&
      a.read_at === b.read_at &&
      a.body === b.body;
    return {
      stored,
      store: async (rows: ApiRow[]) => {
        const fresh = rows.filter((row) => !stored.some((held) => same(held, row)));
        stored.push(...fresh);
        return fresh.length;
      },
    };
  }

  const post = (body: unknown, token: string | null = "user-token") =>
    new Request("https://example.supabase.co/functions/v1/callsling-history-load", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    });
  // "user-token" is a staff member's; "outsider-token" an account not on the staff list (#241).
  const whoIs = async (token: string) =>
    token === "user-token"
      ? { email: "stefan@example.com", staff: true }
      : token === "outsider-token"
        ? { email: "stranger@example.com", staff: false }
        : null;
  const pages = [
    { endpoint: "all-calls", read_at: READ_AT, body: calls },
    { endpoint: "all-text", read_at: READ_AT, body: texts },
  ];

  it("stores every page's rows and says how many each page had and stored", async () => {
    const { stored, store } = fakeStore();

    const response = await handleHistoryLoad(post({ pages }), { whoIs, store });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      pages: [
        { endpoint: "all-calls", rows: 2, stored: 2 },
        { endpoint: "all-text", rows: 1, stored: 1 },
      ],
    });
    expect(stored.map((r) => [r.kind, r.callsling_id, r.feed])).toEqual([
      ["call", "1", "history"],
      ["call", "2", "history"],
      ["text", "9", "history"],
    ]);
  });

  it("stores nothing when the same pages are loaded again", async () => {
    const { stored, store } = fakeStore();
    await handleHistoryLoad(post({ pages }), { whoIs, store });

    const again = await handleHistoryLoad(post({ pages }), { whoIs, store });

    expect(await again.json()).toEqual({
      pages: [
        { endpoint: "all-calls", rows: 2, stored: 0 },
        { endpoint: "all-text", rows: 1, stored: 0 },
      ],
    });
    expect(stored).toHaveLength(3);
  });

  it.each([
    ["no sign-in", null],
    ["a token that isn't a user's", "publishable-key"],
  ])("refuses a request with %s, storing nothing", async (_, token) => {
    const { stored, store } = fakeStore();

    const response = await handleHistoryLoad(post({ pages }, token), { whoIs, store });

    expect(response.status).toBe(401);
    expect(stored).toEqual([]);
  });

  it("refuses an account not on the staff list, storing nothing", async () => {
    const { stored, store } = fakeStore();

    const response = await handleHistoryLoad(post({ pages }, "outsider-token"), { whoIs, store });

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "Only Royal Bully staff can do this." });
    expect(stored).toEqual([]);
  });

  it.each([
    ["no pages", { pages: [] }, "No pages"],
    ["too many pages", { pages: Array(MAX_PAGES + 1).fill(pages[0]) }, `At most ${MAX_PAGES}`],
    [
      "an endpoint the app doesn't keep",
      { pages: [{ ...pages[0], endpoint: "statistics" }] },
      "endpoint",
    ],
    ["no time it was read", { pages: [{ ...pages[0], read_at: "yesterday" }] }, "time it was read"],
    [
      "a page CallSling refused",
      { pages: [pages[0], { ...pages[1], body: '{"code":1013}' }] },
      "Page 2 (all-text)",
    ],
  ])("refuses %s, storing nothing", async (_, body, error) => {
    const { stored, store } = fakeStore();

    const response = await handleHistoryLoad(post(body), { whoIs, store });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: expect.stringContaining(error) });
    expect(stored).toEqual([]);
  });

  it("says which page failed to store, and what was stored before it", async () => {
    let calls = 0;
    const store = async (rows: ApiRow[]) => {
      if (++calls === 2) throw new Error("connection reset");
      return rows.length;
    };

    const response = await handleHistoryLoad(post({ pages }), { whoIs, store });

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "Page 2 wasn't stored: connection reset",
      pages: [{ endpoint: "all-calls", rows: 2, stored: 2 }],
    });
  });

  it("only takes POST", async () => {
    const response = await handleHistoryLoad(
      new Request("https://example.supabase.co/functions/v1/callsling-history-load"),
      { whoIs, store: fakeStore().store },
    );

    expect(response.status).toBe(405);
  });
});
