// @vitest-environment node
// The platform links' reads and writes against the real supabase-js request builder and a small
// PostgREST stand-in (Sol's review 1 of #207): a write that meets no row says so (F1), and a read
// gets every row past the database's 1000 a request (F2).
import { createClient } from "@supabase/supabase-js";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlatformLinkRow } from "@/lib/platform-links";

type Row = PlatformLinkRow;
const table: { rows: Row[] } = { rows: [] };
// Lovable Cloud answers a read with 1000 rows at most, however many it asks for.
const MAX_ROWS = 1000;

function matches(url: URL) {
  const filters = [...url.searchParams].filter(
    ([key]) => key === "client_id" || key === "platform",
  );
  return (row: Row) =>
    filters.every(([column, filter]) => String(row[column as keyof Row]) === filter.slice(3));
}

async function fakePostgrest(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const method = init?.method ?? "GET";
  const prefer = new Headers(init?.headers).get("prefer") ?? "";
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  const reply = (found: Row[], status = 200) =>
    prefer.includes("return=representation")
      ? json(found, status)
      : new Response(null, { status: 204 });
  const hit = matches(url);
  if (method === "GET") {
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const limit = Math.min(Number(url.searchParams.get("limit") ?? MAX_ROWS), MAX_ROWS);
    const order = url.searchParams.get("order");
    const found = table.rows.filter(hit);
    if (order)
      found.sort((a, b) =>
        `${a.client_id}/${a.platform}`.localeCompare(`${b.client_id}/${b.platform}`),
      );
    return json(found.slice(offset, offset + limit));
  }
  const body = init?.body ? (JSON.parse(String(init.body)) as Partial<Row>) : {};
  if (method === "POST") {
    const row = body as Row;
    if (table.rows.some((r) => r.client_id === row.client_id && r.platform === row.platform))
      return json(
        { code: "23505", message: "duplicate key value violates unique constraint" },
        409,
      );
    table.rows.push(row);
    return reply([row], 201);
  }
  if (method === "PATCH") {
    const changed = table.rows.filter(hit);
    for (const row of changed) Object.assign(row, body);
    return reply(changed);
  }
  if (method === "DELETE") {
    const removed = table.rows.filter(hit);
    table.rows = table.rows.filter((r) => !removed.includes(r));
    return reply(removed);
  }
  return json({ message: `${method} isn't faked` }, 405);
}

vi.mock("@/integrations/supabase/client", () => ({
  supabase: createClient("http://fake.supabase.test", "fake-key", {
    global: { fetch: fakePostgrest },
    auth: { persistSession: false },
  }),
}));

const { clearPlatformLink, listPlatformLinks, setPlatformLink } =
  await import("@/lib/platform-links");

const FLYING_COW = "client-flying-cow";
const SID = `AC${"0123456789abcdef".repeat(2)}`;
const OTHER_SID = `AC${"fedcba9876543210".repeat(2)}`;

beforeEach(() => {
  table.rows = [];
});

describe("setPlatformLink", () => {
  it("refuses to change a link cleared elsewhere after the page read it, saving nothing", async () => {
    // The page read Flying Cow's Twilio link; another session cleared it since.
    await expect(
      setPlatformLink({
        clientId: FLYING_COW,
        platform: "twilio",
        link: { externalId: OTHER_SID },
        existing: true,
      }),
    ).rejects.toThrow("was cleared elsewhere meanwhile");
    expect(table.rows).toEqual([]);
  });

  it("changes a link that is still there", async () => {
    table.rows = [
      { client_id: FLYING_COW, platform: "twilio", external_id: SID, none_reason: null },
    ];
    await setPlatformLink({
      clientId: FLYING_COW,
      platform: "twilio",
      link: { noneReason: "texts through another vendor" },
      existing: true,
    });
    expect(table.rows).toEqual([
      {
        client_id: FLYING_COW,
        platform: "twilio",
        external_id: null,
        none_reason: "texts through another vendor",
      },
    ]);
  });
});

describe("clearPlatformLink", () => {
  it("says so when the link was already cleared elsewhere", async () => {
    await expect(clearPlatformLink({ clientId: FLYING_COW, platform: "ghl" })).rejects.toThrow(
      "was already cleared elsewhere",
    );
  });

  it("clears a link that is there", async () => {
    table.rows = [{ client_id: FLYING_COW, platform: "ghl", external_id: null, none_reason: "x" }];
    await clearPlatformLink({ clientId: FLYING_COW, platform: "ghl" });
    expect(table.rows).toEqual([]);
  });
});

describe("listPlatformLinks", () => {
  it("reads every link, past the database's 1000 rows a request", async () => {
    // 334 Clients with all three links: 1002 rows.
    for (let i = 0; i < 334; i++) {
      for (const platform of ["twilio", "ghl", "vapi"] as const) {
        table.rows.push({
          client_id: `client-${String(i).padStart(3, "0")}`,
          platform,
          external_id: null,
          none_reason: "none",
        });
      }
    }
    const read = await listPlatformLinks();
    expect(read).toHaveLength(1002);
    expect(new Set(read.map((r) => `${r.client_id}/${r.platform}`)).size).toBe(1002);
  });
});
