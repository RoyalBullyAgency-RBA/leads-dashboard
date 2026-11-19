// A Client's Jobs out of the database (supabase/migrations/*_jobs.sql), each by its newest
// version with every earlier read (src/lib/jobs.ts), a page at a time.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { readAll } from "@/lib/read-all";
import { readJobs, type ClientJob, type StoredJob } from "@/lib/jobs";

export async function clientJobs(clientId: string): Promise<ClientJob[]> {
  const stored = await readAll<StoredJob>(
    "jobs",
    "id, client_id, jobs_crm, crm_job_id, source, source_name, read_at, stored_at, body, payload",
    "id",
    { client_id: clientId },
  );
  return readJobs(stored);
}

// Whether any Job is held for the Client, read as one row, so a Client's page can link its Jobs
// without reading them all (#228).
export async function clientHasJobs(clientId: string): Promise<boolean> {
  // The generated Database types don't know the jobs table yet; Lovable regenerates them on sync.
  const { data, error } = await (supabase as unknown as SupabaseClient)
    .from("jobs")
    .select("id")
    .eq("client_id", clientId)
    .limit(1);
  if (error) throw error;
  return (data ?? []).length > 0;
}
