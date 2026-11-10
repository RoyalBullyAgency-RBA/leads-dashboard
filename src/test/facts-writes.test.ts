// What the Facts module sends the database (#187, PR #204 review 1): a Client's Facts read in full,
// a page at a time, and each write to a Fact's row applied only to the row as the person saw it.
// The database is a fake PostgREST over one table, answering at most 1000 rows per request.
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  confirmFact,
  listClientFacts,
  removeFact,
  saveFactNone,
  saveFactValue,
  type FactRow,
} from "@/lib/facts";

type Row = Record<string, unknown>;

const server = vi.hoisted(() => ({
  rows: [] as Record<string, unknown>[],
  requests: [] as string[],
}));

// Filters as supabase-js writes them: `col=eq.value` and `col=is.null`.
function matches(row: Row, params: URLSearchParams): boolean {
  for (const [column, filter] of params) {
    if (["select", "offset", "limit", "order", "columns"].includes(column)) continue;
    const [op, ...rest] = filter.split(".");
    const want = rest.join(".");
    if (op === "eq" && String(row[column]) !== want) return false;
    if (op === "is" && want === "null" && row[column] !== null) return false;
  }
  return true;
}

async function fakeFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(typeof input === "string" ? input : input instanceof URL ? input : input.url);
  const method = init?.method ?? "GET";
  server.requests.push(`${method} ${decodeURIComponent(url.search)}`);
  const params = url.searchParams;
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  if (method === "GET") {
    const offset = Number(params.get("offset") ?? 0);
    const limit = Math.min(Number(params.get("limit") ?? 1000), 1000);
    return json(server.rows.filter((r) => matches(r, params)).slice(offset, offset + limit));
  }
  if (method === "POST") {
    const body = JSON.parse(String(init?.body)) as Row;
    if (server.rows.some((r) => r["client_id"] === body["client_id"] && r["key"] === body["key"]))
      return json(
        { code: "23505", message: "duplicate key value violates unique constraint" },
        409,
      );
    server.rows.push({ id: `new-${server.rows.length}`, ...body });
    return json([]);
  }
  const hit = server.rows.filter((r) => matches(r, params));
  if (method === "PATCH") for (const r of hit) Object.assign(r, JSON.parse(String(init?.body)));
  if (method === "DELETE") server.rows = server.rows.filter((r) => !hit.includes(r));
  return json(hit);
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: createClient("http://db.test", "publishable-key", {
    global: { fetch: (input, init) => fakeFetch(input, init) },
    auth: { persistSession: false, autoRefreshToken: false },
  }),
}));

const COW = "c0000000-0000-0000-0000-000000000001";

function fact(over: Partial<FactRow> = {}): FactRow {
  return {
    id: "f1",
    client_id: COW,
    key: "ein",
    value: "12-3456789",
    none_reason: null,
    status: "suggested",
    source: "IRS letter",
    proof_url: null,
    confirmed_by: null,
    confirmed_at: null,
    entered_by: "stefan@example.com",
    entered_at: "2026-11-11T15:00:00.123456+00:00",
    ...over,
  };
}

// The row as the person saw it, then changed by someone else before they submit.
function changedMeanwhile(): FactRow {
  const seen = fact();
  server.rows = [
    {
      ...seen,
      value: "98-7654321",
      entered_by: "michael@example.com",
      entered_at: "2026-11-11T15:05:00+00:00",
    },
  ];
  return seen;
}

const CHANGED = /changed meanwhile/;

beforeEach(() => {
  server.rows = [];
  server.requests = [];
});

describe("reading a Client's Facts", () => {
  it("reads only that Client's, every page of them", async () => {
    const other = "c0000000-0000-0000-0000-000000000002";
    server.rows = [
      ...Array.from({ length: 1000 }, (_, i) =>
        fact({ id: `o${i}`, client_id: other, key: `k${i}` }),
      ),
      ...Array.from({ length: 1005 }, (_, i) => fact({ id: `m${i}`, key: `k${i}` })),
    ];

    const rows = await listClientFacts(COW);

    expect(rows).toHaveLength(1005);
    expect(rows.every((r) => r.client_id === COW)).toBe(true);
    expect(server.requests.filter((r) => r.startsWith("GET"))).toHaveLength(2);
  });
});

describe("a write to a Fact the person saw", () => {
  it("confirms the value seen", async () => {
    server.rows = [fact()];

    await confirmFact({ seen: fact(), confirmedBy: "Michael" });

    expect(server.rows[0]).toMatchObject({ status: "confirmed", confirmed_by: "Michael" });
  });

  it("refuses to confirm a value changed meanwhile", async () => {
    const seen = changedMeanwhile();

    await expect(confirmFact({ seen, confirmedBy: "Michael" })).rejects.toThrow(CHANGED);
    expect(server.rows[0]).toMatchObject({ value: "98-7654321", status: "suggested" });
  });

  it("refuses to confirm a value someone else confirmed meanwhile", async () => {
    server.rows = [fact({ status: "confirmed", confirmed_by: "The Client" })];

    await expect(confirmFact({ seen: fact(), confirmedBy: "Michael" })).rejects.toThrow(CHANGED);
    expect(server.rows[0]).toMatchObject({ confirmed_by: "The Client" });
  });

  it("refuses to change a value changed meanwhile", async () => {
    const seen = changedMeanwhile();
    const write = { value: "11-1111111", source: null, proof_url: null };

    await expect(saveFactValue({ clientId: COW, key: "ein", seen, write })).rejects.toThrow(
      CHANGED,
    );
    expect(server.rows[0]).toMatchObject({ value: "98-7654321" });
  });

  it("refuses to make None a value changed meanwhile", async () => {
    const seen = changedMeanwhile();

    await expect(saveFactNone({ clientId: COW, key: "ein", seen, reason: "Sold" })).rejects.toThrow(
      CHANGED,
    );
    expect(server.rows[0]).toMatchObject({ value: "98-7654321" });
  });

  it("refuses to remove a value changed meanwhile", async () => {
    const seen = changedMeanwhile();

    await expect(removeFact(seen)).rejects.toThrow(CHANGED);
    expect(server.rows).toHaveLength(1);
  });

  it("removes the Fact seen", async () => {
    server.rows = [fact()];

    await removeFact(fact());

    expect(server.rows).toHaveLength(0);
  });

  it("refuses to add a Fact someone else added meanwhile", async () => {
    server.rows = [fact()];
    const write = { value: "11-1111111", source: null, proof_url: null };

    await expect(saveFactValue({ clientId: COW, key: "ein", seen: null, write })).rejects.toThrow(
      CHANGED,
    );
    expect(server.rows).toHaveLength(1);
  });
});
