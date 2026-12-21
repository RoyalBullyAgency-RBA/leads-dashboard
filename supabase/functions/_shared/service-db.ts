import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

// The platform sets both for every function; createClient refuses a missing one too.
export function serviceDb() {
  return createClient(platformEnv("SUPABASE_URL"), platformEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Without database types the SDK types every function's answer as any; rows.ts reads it.
export async function rpc(
  db: SupabaseClient,
  name: string,
  args?: Record<string, unknown>,
): Promise<unknown> {
  const answer = await db.rpc(name, args);
  if (answer.error) throw answer.error;
  const data: unknown = answer.data;
  return data;
}

function platformEnv(name: string): string {
  const value = Deno.env.get(name);
  if (value === undefined) throw new Error(`${name} isn't set`);
  return value;
}
