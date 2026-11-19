// A Client's Jobs out of the database (supabase/migrations/*_jobs.sql), each by its newest
// version with every earlier read (src/lib/jobs.ts), a page at a time.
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
