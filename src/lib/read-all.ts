// The database answers at most 1000 rows a request. Paged by key, not offset: a row removed
// mid-read would make an offset skip one.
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
    const last = rows.at(-1);
    if (rows.length < PAGE || last === undefined || last === null) return all;
    after = last[key];
  }
}
