// Every row of a table or view, a page at a time: the database answers a read with 1000 rows at
// most, however many it asks for (review 4 of #152, F5). Each page is the rows after the last one
// read, by a unique column, so a row removed between two pages can't make the read skip one it
// hasn't reached, as a page by position would (#111's review 2, F4). `where` keeps only the rows
// whose columns equal the values given, such as one Client's.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

const PAGE = 1000;

export async function readAll<T>(
  table: string,
  columns: string,
  key: keyof T & string,
  where: Partial<Record<keyof T & string, string>> = {},
) {
  const all: T[] = [];
  for (let after: unknown = null; ;) {
    let query = (supabase as unknown as SupabaseClient)
      .from(table)
      .select(columns)
      .order(key)
      .limit(PAGE);
    for (const [column, value] of Object.entries(where)) query = query.eq(column, value as string);
    if (after !== null) query = query.gt(key, after);
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data as T[] | null) ?? [];
    all.push(...rows);
    if (rows.length < PAGE) return all;
    after = rows[rows.length - 1]![key];
  }
}
