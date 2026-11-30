import { describe, expect, it, vi } from "vitest";
import { listClientDomains, type DomainRow } from "@/lib/contacts";

type Store = {
  rows: DomainRow[];
  afterRequest: (request: number) => void;
};

const store = vi.hoisted((): Store => ({ rows: [], afterRequest: () => undefined }));

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: () => {
      let after: string | null = null;
      let offset = 0;
      let limit = Infinity;
      const query = {
        select: () => query,
        order: () => query,
        gt: (_column: string, value: string) => ((after = value), query),
        range: (from: number, to: number) => ((offset = from), (limit = to - from + 1), query),
        limit: (count: number) => ((limit = count), query),
        then: (resolve: (answer: { data: unknown[]; error: null }) => void) => {
          const data = [...store.rows]
            .sort((a, b) => a.id.localeCompare(b.id))
            .filter((row) => after === null || row.id > after)
            .slice(offset, offset + Math.min(limit, 1000));
          requests += 1;
          store.afterRequest(requests);
          resolve({ data, error: null });
        },
      };
      return query;
    },
  },
}));
let requests = 0;

const stored = (id: string, clientId: string, name: string): DomainRow => ({
  id,
  client_id: clientId,
  name,
  role: "facade_domain",
  owner: null,
  owner_company: null,
  dns_control: null,
  dns_company: null,
  mail_host: null,
  mail_company: null,
});
const names = (rows: DomainRow[]) => rows.map((row) => row.name);

describe("every Client's domains", () => {
  it("keeps a domain past the first 1000 when one already read is removed meanwhile", async () => {
    requests = 0;
    store.rows = [
      ...Array.from({ length: 1000 }, (_, i) =>
        stored(`d0-${String(i).padStart(4, "0")}`, "nu-sunn", `nusunn${String(i)}.example`),
      ),
      stored("f9-last", "flying-cow", "flyingcow.example"),
    ];
    // Another session removes a domain from the first page once it has been answered.
    store.afterRequest = (request) => {
      if (request === 1) store.rows = store.rows.filter((row) => row.id !== "d0-0000");
    };
    const rows = await listClientDomains();
    expect(names(rows).filter((name) => name.startsWith("flyingcow"))).toEqual([
      "flyingcow.example",
    ]);
  });

  it("reads each stored domain once over several pages", async () => {
    requests = 0;
    store.rows = Array.from({ length: 2500 }, (_, i) =>
      stored(`d-${String(i).padStart(4, "0")}`, "nu-sunn", `nusunn${String(i)}.example`),
    );
    store.afterRequest = () => undefined;
    const rows = await listClientDomains();
    expect(rows).toHaveLength(2500);
    expect(new Set(names(rows)).size).toBe(2500);
  });
});
