// @vitest-environment node
import { expect, it, vi } from "vitest";
import { clientJobs } from "@/lib/client-jobs";
import { defined } from "./defined";

type Rows = Record<string, Record<string, unknown>[]>;

const stand_in = vi.hoisted((): { tables: Rows; asked: string[] } => {
  const version = (client: string, job: number, status: string, readAt: string) => {
    const payload = { id: `job_${String(job)}`, work_status: status, total_amount: 100 };
    return {
      id: `${client}-${String(job)}-${readAt}`,
      client_id: client,
      jobs_crm: "Housecall Pro",
      crm_job_id: `job_${String(job)}`,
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
  return { tables: { jobs }, asked: [] };
});

vi.mock("@/integrations/supabase/client", async () => {
  const { createClient } = await import("@supabase/supabase-js");
  return {
    supabase: createClient("https://local-review.invalid", "local-test-key", {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: {
        fetch: (input: RequestInfo | URL) => {
          const url = new URL(input instanceof Request ? input.url : input);
          stand_in.asked.push(url.search);
          const stored = stand_in.tables[url.pathname.split("/").at(-1) ?? ""];
          if (stored === undefined)
            return Promise.reject(new Error(`Unexpected local test request: ${url.pathname}`));
          const key = url.searchParams.get("order")?.split(".")[0];
          let rows =
            key !== undefined && key !== ""
              ? [...stored].sort((a, b) => String(a[key]).localeCompare(String(b[key])))
              : stored;
          for (const [column, filter] of url.searchParams) {
            if (filter.startsWith("gt."))
              rows = rows.filter((r) => String(r[column]).localeCompare(filter.slice(3)) > 0);
            if (filter.startsWith("eq."))
              rows = rows.filter((r) => String(r[column]) === filter.slice(3));
          }
          const asked = Number(url.searchParams.get("limit") ?? rows.length);
          return Promise.resolve(
            new Response(JSON.stringify(rows.slice(0, Math.min(asked, 1000))), {
              status: 200,
              headers: { "content-type": "application/json" },
            }),
          );
        },
      },
    }),
  };
});

it("reads a Client's Jobs past 1000 rows, each by its newest version, and no other Client's", async () => {
  const jobs = await clientJobs("client-a");
  expect(jobs).toHaveLength(1001);
  const seventh = defined(jobs.find(({ job }) => job.crmJobId === "job_7"));
  expect(seventh.job.status).toBe("complete rated");
  expect(seventh.reads.map((read) => read.status)).toEqual(["complete rated", "scheduled"]);
  expect(stand_in.asked.every((search) => search.includes("client_id=eq.client-a"))).toBe(true);
});
