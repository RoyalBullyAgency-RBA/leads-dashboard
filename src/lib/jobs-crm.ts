import { supabase } from "@/integrations/supabase/client";
import { oneOf } from "@/lib/one-of";

export const JOBS_INTAKES = ["API", "manual export", "unknown"] as const;
export type JobsIntake = (typeof JOBS_INTAKES)[number];

export const JOBS_ACCESS = ["none", "asked", "have access"] as const;
export type JobsAccess = (typeof JOBS_ACCESS)[number];

export type JobsCrm = {
  jobs_crm: string | null;
  jobs_intake: JobsIntake;
  jobs_access: JobsAccess;
};

export function jobsCrmOf(row: {
  jobs_crm: string | null;
  jobs_intake: string;
  jobs_access: string;
}): JobsCrm {
  return {
    jobs_crm: row.jobs_crm,
    jobs_intake: oneOf(JOBS_INTAKES, row.jobs_intake),
    jobs_access: oneOf(JOBS_ACCESS, row.jobs_access),
  };
}

export type JobsCrmKeySet = { set_at: string; set_by: string | null };

export async function changeJobsCrm({ id, ...crm }: JobsCrm & { id: string }) {
  const jobsCrm = crm.jobs_crm?.trim() ?? "";
  const { error } = await supabase
    .from("clients")
    .update({ ...crm, jobs_crm: jobsCrm === "" ? null : jobsCrm })
    .eq("id", id);
  if (error) throw error;
}

export async function getJobsCrmKeySet(clientId: string): Promise<JobsCrmKeySet | null> {
  const { data, error } = await supabase.rpc("jobs_crm_key_set", { client: clientId });
  if (error) throw error;
  return data[0] ?? null;
}

export async function setJobsCrmKey({ clientId, key }: { clientId: string; key: string }) {
  const { error } = await supabase.rpc("set_jobs_crm_key", {
    client: clientId,
    jobs_crm_key: key.trim(),
  });
  if (error) throw error;
}

export async function removeJobsCrmKey(clientId: string) {
  const { error } = await supabase.rpc("remove_jobs_crm_key", { client: clientId });
  if (error) throw error;
}
