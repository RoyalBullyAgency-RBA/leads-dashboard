// Every row of a table or view, a page at a time: the database answers a read with 1000 rows at
// most, however many it asks for (review 4 of #152, F5). Ordered by a unique column, so the pages
// neither skip nor repeat a row while nothing changes; a row added mid-read can shift the pages
// down, so each comes back once by that column.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

const PAGE = 1000;

export async function readAll<T>(table: string, columns: string, key: keyof T & string) {
  const all = new Map<unknown, T>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await (supabase as unknown as SupabaseClient)
      .from(table)
      .select(columns)
      .order(key)
      .range(from, from + PAGE - 1);
    if (error) throw error;
    const rows = (data as T[] | null) ?? [];
    for (const row of rows) all.set(row[key], row);
    if (rows.length < PAGE) return [...all.values()];
  }
}
