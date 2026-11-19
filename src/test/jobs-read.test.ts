// @vitest-environment node
// A Client's Jobs read out of the database (#226): only that Client's stored versions, a page at
// a time past the database's 1000 rows, each Job by its newest version. Run through the real
// Supabase query builder against a local stand-in that caps each answer at 1000 rows, as Lovable
// Cloud does; no request leaves this process. Made-up rows only.
import { expect, it, vi } from "vitest";
import { clientJobs } from "@/lib/client-jobs";

const stand_in = vi.hoisted(() => {
  const version = (client: string, job: number, status: string, readAt: string) => {
    const payload = { id: `job_${job}`, work_status: status, total_amount: 100 };
    return {
      id: `${client}-${job}-${readAt}`,
      client_id: client,
      jobs_crm: "Housecall Pro",
      crm_job_id: `job_${job}`,
      source: "file",
      source_name: "Made-up export",
      read_at: readAt,
      stored_at: readAt,
      body: JSON.stringify(payload),
      payload,
    };
  };
  const jobs = [
    ...Array.from({ length: 1001 }, (_, i) =>
      version("client-a", i, "scheduled", "2025-12-02T10:00:00Z"),
    ),
    version("client-a", 7, "complete rated", "2026-01-05T10:00:00Z"),
    version("client-b", 1, "scheduled", "2025-12-02T10:00:00Z"),
  ];
  return { tables: { jobs } as Record<string, Record<string, unknown>[]>, asked: [] as string[] };
});

vi.mock("@/integrations/supabase/client", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://local-review.invalid", "local-test-key", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: async (input: RequestInfo | URL) => {
          const url = new URL(String(input));
          stand_in.asked.push(url.search);
          const stored = stand_in.tables[url.pathname.split("/").at(-1)!];
          if (!stored) throw new Error(`Unexpected local test request: ${url.pathname}`);
          const key = url.searchParams.get("order")?.split(".")[0];
          let rows = key
            ? [...stored].sort((a, b) => String(a[key]).localeCompare(String(b[key])))
            : stored;
          for (const [column, filter] of url.searchParams) {
            if (filter.startsWith("gt."))
              rows = rows.filter((r) => String(r[column]).localeCompare(filter.slice(3)) > 0);
            if (filter.startsWith("eq."))
              rows = rows.filter((r) => String(r[column]) === filter.slice(3));
          }
          const asked = Number(url.searchParams.get("limit") ?? rows.length);
          return new Response(JSON.stringify(rows.slice(0, Math.min(asked, 1000))), {
            status: 200,
            headers: { "content-type": "application/json" },
          });
        },
      },
    }),
  };
});

it("reads a Client's Jobs past 1000 rows, each by its newest version, and no other Client's", async () => {
  const jobs = await clientJobs("client-a");
  expect(jobs).toHaveLength(1001);
  const seventh = jobs.find(({ job }) => job.crmJobId === "job_7")!;
  expect(seventh.job.status).toBe("complete rated");
  expect(seventh.reads.map((read) => read.status)).toEqual(["complete rated", "scheduled"]);
  expect(stand_in.asked.every((search) => search.includes("client_id=eq.client-a"))).toBe(true);
});
