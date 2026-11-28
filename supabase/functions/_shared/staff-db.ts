// Deno only: the tests fake WhoIs.
import type { SupabaseClient } from "npm:@supabase/supabase-js@2";
import type { WhoIs } from "./staff.ts";

export function whoIs(db: SupabaseClient): WhoIs {
  return async (token) => {
    const { data } = await db.auth.getUser(token);
    if (!data.user) return null;
    const { data: row, error } = await db
      .from("staff")
      .select("user_id")
      .eq("user_id", data.user.id)
      .maybeSingle();
    if (error) throw error;
    return { email: data.user.email ?? null, staff: Boolean(row) };
  };
}
