import { createClient } from "npm:@supabase/supabase-js@2";

// The platform sets both for every function; createClient refuses a missing one too.
export function serviceDb() {
  return createClient(platformEnv("SUPABASE_URL"), platformEnv("SUPABASE_SERVICE_ROLE_KEY"), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function platformEnv(name: string): string {
  const value = Deno.env.get(name);
  if (value === undefined) throw new Error(`${name} isn't set`);
  return value;
}
