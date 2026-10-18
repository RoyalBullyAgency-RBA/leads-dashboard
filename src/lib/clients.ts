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

// A tracking number's Source label (#32), keyed by CallSling's tracking number ID. A row exists
// once a label has been saved for it; until then the number is known only from its deliveries.
export type CallSlingNumber = {
  tracking_number_id: string;
  phone_number: string;
  // null is "no Source yet": the number stands for itself.
  source: string | null;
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

// Why a name can't be saved, or null if it can. Names are unique in the database; the app also
// refuses one that differs only in case or spacing, which reads as the same Client (#29, Claude's
// call). `except` is the Client being renamed, so keeping its own name isn't a clash.
export function clientNameProblem(
  name: string,
  clients: Pick<Client, "id" | "name">[],
  except?: string,
): string | null {
  const wanted = tidyName(name);
  if (!wanted) return "Type the Client's name.";
  const clash = clients.find((c) => c.id !== except && sameName(c.name, wanted));
  return clash ? `There's already a Client named ${clash.name}.` : null;
}

export function tidyName(name: string): string {
  return name.trim().replace(/\s+/g, " ");
}

function sameName(a: string, b: string): boolean {
  return tidyName(a).toLowerCase() === tidyName(b).toLowerCase();
}

export async function addClient(name: string): Promise<Client> {
  const { data, error } = await db()
    .from("clients")
    .insert({ name: tidyName(name) })
    .select("id, name, facade_email, flag, created_at")
    .single();
  if (error) throw writeError(error, name);
  return data as Client;
}

export async function renameClient({ id, name }: { id: string; name: string }): Promise<void> {
  const { error } = await db()
    .from("clients")
    .update({ name: tidyName(name) })
    .eq("id", id);
  if (error) throw writeError(error, name);
}

// Why a Facade email can't be saved, or null if it can. Empty is allowed: it clears the field.
// Only the shape is checked; whether the address receives mail is for the Facade email Channel
// (out of scope in #27).
export function facadeEmailProblem(email: string): string | null {
  const wanted = email.trim();
  if (!wanted || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(wanted)) return null;
  return "That isn't an email address. It looks like name@example.com.";
}

export async function setFacadeEmail({ id, email }: { id: string; email: string }): Promise<void> {
  const { error } = await db()
    .from("clients")
    .update({ facade_email: email.trim() || null })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

// The database's unique name is the last word, for a Client added elsewhere since the list loaded.
function writeError(error: { code?: string; message: string }, name: string): Error {
  if (error.code === "23505") return new Error(`There's already a Client named ${tidyName(name)}.`);
  return new Error(error.message);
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

export async function listCallSlingNumbers(): Promise<CallSlingNumber[]> {
  const { data, error } = await db()
    .from("callsling_numbers")
    .select("tracking_number_id, phone_number, source");
  if (error) throw error;
  return (data as CallSlingNumber[] | null) ?? [];
}

// Saves a number's Source label on the CallSling page (#32); empty clears it. A number known only
// from its deliveries gets its row here, so one write covers both, even if someone else saved
// the first label meanwhile.
export async function setSourceLabel({
  trackingNumberId,
  phoneNumber,
  source,
}: {
  trackingNumberId: string;
  phoneNumber: string;
  source: string;
}) {
  const { error } = await db()
    .from("callsling_numbers")
    .upsert(
      {
        tracking_number_id: trackingNumberId,
        phone_number: phoneNumber,
        source: tidyName(source) || null,
      },
      { onConflict: "tracking_number_id" },
    );
  if (error) throw error;
}
