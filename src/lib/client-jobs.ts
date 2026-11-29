import { supabase } from "@/integrations/supabase/client";
import { readAll } from "@/lib/read-all";
import { JOB_SOURCES, readJobs, type ClientJob } from "@/lib/jobs";
import { oneOf } from "@/lib/one-of";

export async function clientJobs(clientId: string): Promise<ClientJob[]> {
  const stored = await readAll(
    () =>
      supabase
        .from("jobs")
        .select(
          "id, client_id, jobs_crm, crm_job_id, source, source_name, read_at, stored_at, body, payload",
        )
        .eq("client_id", clientId),
    "id",
  );
  return readJobs(stored.map((job) => ({ ...job, source: oneOf(JOB_SOURCES, job.source) })));
}
