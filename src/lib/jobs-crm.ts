// A Client's Jobs CRM (#118, spec #102 stories 58-62): which one, how its Jobs come in and our
// access, which are Client columns, and a key for it. The key is written through the database's
// functions into a table no browser may read; the browser only ever learns when it was set and by
// whom. The database logs each change in the Client's History, a key as "set" or "removed". See
// supabase/migrations/*_jobs_crm.sql.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// The generated Database types don't know these columns and functions yet; Lovable regenerates
// them on sync.
const db = () => supabase as unknown as SupabaseClient;

export const JOBS_INTAKES = ["API", "manual export", "unknown"] as const;
export type JobsIntake = (typeof JOBS_INTAKES)[number];

export const JOBS_ACCESS = ["none", "asked", "have access"] as const;
export type JobsAccess = (typeof JOBS_ACCESS)[number];

export type JobsCrm = {
  // null is "unknown".
  jobs_crm: string | null;
  jobs_intake: JobsIntake;
  jobs_access: JobsAccess;
};

// When a Client's key was set and by whom (the signed-in user's email; null outside the app).
export type JobsCrmKeySet = { set_at: string; set_by: string | null };

// An empty box saves as "unknown".
export async function changeJobsCrm({ id, ...crm }: JobsCrm & { id: string }) {
  const { error } = await db()
    .from("clients")
    .update({ ...crm, jobs_crm: crm.jobs_crm?.trim() || null })
    .eq("id", id);
  if (error) throw error;
}

// null when the Client has no key.
export async function getJobsCrmKeySet(clientId: string): Promise<JobsCrmKeySet | null> {
  const { data, error } = await db().rpc("jobs_crm_key_set", { client: clientId });
  if (error) throw error;
  return (data as JobsCrmKeySet[] | null)?.[0] ?? null;
}

// Sets or replaces the key. Nothing of it comes back.
export async function setJobsCrmKey({ clientId, key }: { clientId: string; key: string }) {
  const { error } = await db().rpc("set_jobs_crm_key", {
    client: clientId,
    jobs_crm_key: key.trim(),
  });
  if (error) throw error;
}

export async function removeJobsCrmKey(clientId: string) {
  const { error } = await db().rpc("remove_jobs_crm_key", { client: clientId });
  if (error) throw error;
}
