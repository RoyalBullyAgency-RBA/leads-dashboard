// @vitest-environment node
// Review 4 of #152, F5: the database answers a read with 1000 rows at most, so every read a
// Facade phone's ring-to rests on is read a page at a time: the ring-to numbers by Client, the
// numbers table and the companies (which Client a number is), and the contacts (the Own phones it
// is checked against). Run through the real Supabase query builder against a local stand-in that
// caps each answer at 1000 rows, as Lovable Cloud does; no request leaves this process.
import { expect, it, vi } from "vitest";
import { listCallSlingCompanies, listCallSlingNumbers } from "@/lib/clients";
import { clientContacts, listClientContacts, listRingTos } from "@/lib/contacts";
import { apiRow } from "./fixtures/deliveries";

const MORE_THAN_A_PAGE = 1001;

const tables = vi.hoisted(() => {
  const n = 1001;
  const ids = Array.from({ length: n }, (_, i) => i);
  return {
    // Only the last number has a ring-to number saved, at Client B.
    facade_phone_ring_tos_by_client: ids.map((i) => ({
      tracking_number_id: String(70000 + i),
      client_id: i === n - 1 ? "client-b" : "client-a",
      phone_number: i === n - 1 ? "+15550100911" : `+1555${70000 + i}`,
      ring_to: i === n - 1 ? "2145550100" : null,
    })),
    callsling_numbers: ids.map((i) => ({
      tracking_number_id: String(70000 + i),
      phone_number: `+1555${70000 + i}`,
      company_id: "100",
      source: null,
    })),
    callsling_companies: ids.map((i) => ({
      company_id: String(100 + i),
      company_name: `Company ${100 + i}`,
      campaign_id: null,
      campaign_name: null,
      client_id: null,
    })),
    client_contacts: ids.map((i) => ({
      id: `contact-${i}`,
      client_id: "client-a",
      kind: "own_phone",
      value: `(214) 555-${String(i).padStart(4, "0")}`,
      forwards_to: [],
      status: "confirmed",
      origin: "app",
      origin_date: "2026-11-04",
    })),
  } as Record<string, Record<string, unknown>[]>;
});

vi.mock("@/integrations/supabase/client", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://local-review.invalid", "local-test-key", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
          const url = new URL(String(input));
          const rows = tables[url.pathname.split("/").at(-1)!];
          if (!rows) throw new Error(`Unexpected local test request: ${url.pathname}`);
          const range = new Headers(init?.headers).get("range")?.split("-").map(Number);
          const from = Number(url.searchParams.get("offset") ?? range?.[0] ?? 0);
          const asked = Number(
            url.searchParams.get("limit") ?? (range ? range[1]! - from + 1 : rows.length),
          );
          return new Response(JSON.stringify(rows.slice(from, from + Math.min(asked, 1000))), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        },
      },
    }),
  };
});

it("reads every ring-to number by Client, the numbers, the companies and the contacts, past 1000 rows", async () => {
  expect(await listRingTos()).toHaveLength(MORE_THAN_A_PAGE);
  expect(await listCallSlingNumbers()).toHaveLength(MORE_THAN_A_PAGE);
  expect(await listCallSlingCompanies()).toHaveLength(MORE_THAN_A_PAGE);
  expect(await listClientContacts()).toHaveLength(MORE_THAN_A_PAGE);
});

it("keeps a saved ring-to number shown and editable when 1000 other numbers have none", async () => {
  const view = clientContacts({
    clientId: "client-b",
    rows: [],
    global: null,
    companies: [
      {
        company_id: "100",
        company_name: "Company B",
        campaign_id: null,
        campaign_name: null,
        client_id: "client-b",
      },
    ],
    numbers: [],
    seenNumbers: [],
    apiRows: [
      apiRow("target", "tracking_number", {
        tracking_number_id: 71000,
        tracking_phone_number: "+15550100911",
        company_id: 100,
        number_status: "Active",
      }),
    ],
    ringTos: await listRingTos(),
  });
  const phones = view.fields.find((field) => field.kind === "facade_phone")!.contacts;
  expect(phones.map((p) => [p.value, p.ringTo])).toEqual([
    ["+15550100911", { value: "2145550100", check: "differs" }],
  ]);
});
