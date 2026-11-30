import { PostgrestError } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { readAll } from "@/lib/read-all";

type Row = { key: string; rank: number };
type Call = ["order", string] | ["limit", number] | ["gt", string, unknown];
type Answer = { data: Row[] | null; error: PostgrestError | null };

// A table that answers like PostgREST: sorted by the ordered column, after the gt value, at most
// the limit and never more than 1000 rows.
function table(rows: Row[]) {
  const requests: Call[][] = [];
  const query = () => {
    const calls: Call[] = [];
    requests.push(calls);
    let sortBy: keyof Row | undefined;
    let after: { column: keyof Row; value: unknown } | undefined;
    let limit = Infinity;
    const columnOf = (column: string): keyof Row => {
      if (column !== "key" && column !== "rank") throw new Error(`no column ${column}`);
      return column;
    };
    const page = {
      order: (column: string) => (calls.push(["order", column]), (sortBy = columnOf(column)), page),
      limit: (count: number) => (calls.push(["limit", count]), (limit = count), page),
      gt: (column: string, value: unknown) => (
        calls.push(["gt", column, value]),
        (after = { column: columnOf(column), value }),
        page
      ),
      then: ((onfulfilled, onrejected) => {
        const sorted = [...rows].sort((a, b) =>
          sortBy === undefined ? 0 : String(a[sortBy]).localeCompare(String(b[sortBy])),
        );
        const data = sorted
          .filter((row) => after === undefined || String(row[after.column]) > String(after.value))
          .slice(0, Math.min(limit, 1000));
        return Promise.resolve({ data, error: null }).then(onfulfilled, onrejected);
      }) satisfies PromiseLike<Answer>["then"],
    };
    return page;
  };
  return { query, requests };
}

const key = (i: number) => `k-${String(i).padStart(4, "0")}`;

describe("readAll", () => {
  it("reads every row once, in key order, a page of 1000 after the last key at a time", async () => {
    // Stored out of key order, and with a second column that sorts differently.
    const rows = Array.from({ length: 2001 }, (_, i) => ({
      key: key(i),
      rank: 2001 - i,
    })).reverse();
    const { query, requests } = table(rows);

    const read = await readAll(query, "key");

    expect(read.map((row) => row.key)).toEqual(Array.from({ length: 2001 }, (_, i) => key(i)));
    expect(requests).toEqual([
      [
        ["order", "key"],
        ["limit", 1000],
      ],
      [
        ["order", "key"],
        ["limit", 1000],
        ["gt", "key", key(999)],
      ],
      [
        ["order", "key"],
        ["limit", 1000],
        ["gt", "key", key(1999)],
      ],
    ]);
  });

  it("stops after one request when the first page is short", async () => {
    const { query, requests } = table([{ key: key(0), rank: 0 }]);
    expect(await readAll(query, "key")).toEqual([{ key: key(0), rank: 0 }]);
    expect(requests).toHaveLength(1);
  });

  it("throws the database's error", async () => {
    const error = new PostgrestError({ message: "denied", details: "", hint: "", code: "42501" });
    const failing = () => {
      const page = {
        order: () => page,
        limit: () => page,
        gt: () => page,
        then: ((onfulfilled, onrejected) =>
          Promise.resolve({ data: null, error }).then(
            onfulfilled,
            onrejected,
          )) satisfies PromiseLike<Answer>["then"],
      };
      return page;
    };
    await expect(readAll<Row>(failing, "key")).rejects.toBe(error);
  });
});
