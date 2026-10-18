// The browser's side of Clients and their CallSling links (#27, #28). Clients are the app's own
// records, seeded once from CallSling's companies; each CallSling company is linked to one Client
// by its campaign ID. See supabase/migrations/*_clients.sql.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// The generated Database types don't know these tables yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

export type Client = {
  id: string;
  name: string;
  facade_email: string | null;
  // An open question about the Client, shown as a flag until it is settled.
  flag: string | null;
  created_at: string;
};

// Keyed by campaign ID: each CallSling company has exactly one campaign (#27, Claude's call).
export type CallSlingCompany = {
  campaign_id: string;
  campaign_name: string;
  company_name: string;
  company_id: string | null;
  // null is "Not assigned": its Messages wait in Unassigned.
  client_id: string | null;
};

// Alphabetical, as the switcher and the Clients list show them.
export async function listClients(): Promise<Client[]> {
  const { data, error } = await db()
    .from("clients")
    .select("id, name, facade_email, flag, created_at");
  if (error) throw error;
  return ((data as Client[] | null) ?? []).sort((a, b) => a.name.localeCompare(b.name));
}

export async function listCallSlingCompanies(): Promise<CallSlingCompany[]> {
  const { data, error } = await db()
    .from("callsling_companies")
    .select("campaign_id, campaign_name, company_name, company_id, client_id");
  if (error) throw error;
  return ((data as CallSlingCompany[] | null) ?? []).sort((a, b) =>
    a.company_name.localeCompare(b.company_name),
  );
}

// Links a company to a Client, or to none with null ("Not assigned"), on the CallSling page (#30).
export async function linkCallSlingCompany(campaignId: string, clientId: string | null) {
  const { error } = await db()
    .from("callsling_companies")
    .update({ client_id: clientId })
    .eq("campaign_id", campaignId);
  if (error) throw error;
}

// A company known only from a delivery gets its row when it is first linked (#27, "Unknown
// companies"), named as CallSling named it.
export async function addCallSlingCompany(company: CallSlingCompany) {
  const { error } = await db().from("callsling_companies").insert(company);
  if (error) throw error;
}
