// The database answers at most 1000 rows a request. Paged by key, not offset: a row removed
// mid-read would make an offset skip one.
import type { PostgrestError } from "@supabase/supabase-js";

const PAGE = 1000;

// What readAll needs of a supabase-js query, which types each row from the table and the columns
// it selects.
type PageQuery<Row> = PromiseLike<{ data: Row[] | null; error: PostgrestError | null }> & {
  order: (column: string) => PageQuery<Row>;
  limit: (count: number) => PageQuery<Row>;
  gt: (column: string, value: unknown) => PageQuery<Row>;
};

export async function readAll<Row extends object>(
  query: () => PageQuery<Row>,
  key: keyof Row & string,
): Promise<Row[]> {
  const all: Row[] = [];
  for (let after: Row[keyof Row] | undefined; ;) {
    let page = query().order(key).limit(PAGE);
    if (after !== undefined) page = page.gt(key, after);
    const { data, error } = await page;
    if (error) throw error;
    const rows = data ?? [];
    all.push(...rows);
    const last = rows.at(-1);
    if (rows.length < PAGE || last === undefined) return all;
    after = last[key];
  }
}
