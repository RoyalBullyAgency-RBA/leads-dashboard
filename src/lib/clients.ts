// The browser's side of Clients and their CallSling links (#27, #28). Clients are the app's own
// records, seeded once from CallSling's companies; each CallSling company is linked to one Client
// by its company ID (#67). See supabase/migrations/*_clients.sql and *_by_company_id.sql.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// The generated Database types don't know these tables yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

export type Client = {
  id: string;
  name: string;
  // An open question about the Client, shown as a flag until it is settled.
  flag: string | null;
  created_at: string;
};

// Keyed by CallSling's company ID (#67): API calls carry a tracking number but no campaign, and a
// tracking number names its company. The campaign is the one CallSling last named for it, if any.
export type CallSlingCompany = {
  company_id: string;
  company_name: string;
  campaign_id: string | null;
  campaign_name: string | null;
  // null is "Not assigned": its Messages wait in Unassigned.
  client_id: string | null;
};

// A tracking number's Source label (#32), keyed by CallSling's tracking number ID. The database
// adds a number's row as its first delivery is stored (supabase/migrations/*_callsling_numbers.sql).
export type CallSlingNumber = {
  tracking_number_id: string;
  phone_number: string;
  // The company CallSling names for it; null for a number on a campaign whose company is gone.
  company_id: string | null;
  // null is "no Source yet": the number stands for itself.
  source: string | null;
};

// Alphabetical, as the switcher and the Clients list show them.
export async function listClients(): Promise<Client[]> {
  const { data, error } = await db().from("clients").select("id, name, flag, created_at");
  if (error) throw error;
  return ((data as Client[] | null) ?? []).sort((a, b) => a.name.localeCompare(b.name));
}

export async function listCallSlingCompanies(): Promise<CallSlingCompany[]> {
  const { data, error } = await db()
    .from("callsling_companies")
    .select("company_id, company_name, campaign_id, campaign_name, client_id");
  if (error) throw error;
  return ((data as CallSlingCompany[] | null) ?? []).sort((a, b) =>
    a.company_name.localeCompare(b.company_name),
  );
}

// Why a name can't be saved, or null if it can. A name that differs only in case or spacing reads
// as the same Client (#29, Claude's call), and the database's unique index compares them the same
// way. `except` is the Client being renamed, so keeping its own name isn't a clash.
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
    .select("id, name, flag, created_at")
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

// The database's unique name is the last word, for a Client added elsewhere since the list loaded.
function writeError(error: { code?: string; message: string }, name: string): Error {
  if (error.code === "23505") return new Error(`There's already a Client named ${tidyName(name)}.`);
  return new Error(error.message);
}

// Links a company to a Client, or to none with null ("Not assigned"), on the CallSling page (#30).
export async function linkCallSlingCompany(companyId: string, clientId: string | null) {
  const { error } = await db()
    .from("callsling_companies")
    .update({ client_id: clientId })
    .eq("company_id", companyId);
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
    .select("tracking_number_id, phone_number, company_id, source");
  if (error) throw error;
  return (data as CallSlingNumber[] | null) ?? [];
}

// Saves a number's Source label on the CallSling page (#32); empty clears it. An upsert, so it also
// adds the row of a number the table doesn't have yet: one whose delivery's trigger gave up, say.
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

// Whether a Client has a connection: today, at least one CallSling company linked to it (#174,
// story 6). A later connection (Facade email, forms) joins here, so the switcher lists a Client
// fed only by it.
export function connectedClientIds(companies: Pick<CallSlingCompany, "client_id">[]): Set<string> {
  return new Set(companies.flatMap((c) => (c.client_id ? [c.client_id] : [])));
}

// The switcher's Clients (#174): every Client with a connection, alphabetically, the inactive ones
// in their own group. A Client with no connection is left out; the agency Clients page still lists
// it. Inactive reads #109's `active` flag; until a Client has one, it counts as active.
export function switcherClients<
  T extends Pick<Client, "id" | "name"> & { active?: boolean | null | undefined },
>(clients: T[], companies: Pick<CallSlingCompany, "client_id">[]): { active: T[]; inactive: T[] } {
  const connected = connectedClientIds(companies);
  const listed = clients
    .filter((c) => connected.has(c.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    active: listed.filter((c) => c.active !== false),
    inactive: listed.filter((c) => c.active === false),
  };
}
