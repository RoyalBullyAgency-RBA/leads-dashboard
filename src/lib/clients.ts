// The browser's side of Clients and their CallSling links (#27, #28). Clients are the app's own
// records, seeded once from CallSling's companies; each CallSling company is linked to one Client
// by its company ID (#67). See supabase/migrations/*_clients.sql and *_by_company_id.sql.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { JobsCrm } from "@/lib/jobs-crm";
import { readAll } from "@/lib/read-all";

// The generated Database types don't know these tables yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

// With its Jobs CRM, how its Jobs come in and our access (#118).
export type Client = JobsCrm & {
  id: string;
  name: string;
  // An open question about the Client, shown as a flag until it is settled.
  flag: string | null;
  // Whether Royal Bully still works for it (#109). An inactive Client's Messages are still
  // captured and kept; it is marked inactive wherever it is listed.
  active: boolean;
  // Its business details (#109, spec #102 stories 6, 11): null is "None yet".
  trade: string | null;
  service_area: string | null;
  owner_name: string | null;
  created_at: string;
};

export type BusinessDetailKey = "trade" | "service_area" | "owner_name";

// Only these until a feature needs more (#102, story 11). The facts #126 adds for A2P and the voice
// agent are a spec of their own, added beside these.
const BUSINESS_DETAILS: { key: BusinessDetailKey; label: string }[] = [
  { key: "trade", label: "Trade" },
  { key: "service_area", label: "Service area" },
  { key: "owner_name", label: "Owner's name" },
];

export type BusinessDetail = {
  key: BusinessDetailKey;
  label: string;
  value: string | null;
  // What the page shows: the value, or "None yet", so missing is clearly missing (#102, story 5).
  shown: string;
};

// A Client's business details as its config page lists them. A Client with no Client site and no
// CallSling company has them all the same (#102, story 9).
export function businessDetails(client: Client): BusinessDetail[] {
  return BUSINESS_DETAILS.map(({ key, label }) => {
    const value = client[key];
    return { key, label, value, shown: value ?? "None yet" };
  });
}

// A detail as typed, trimmed and with runs of spaces closed up; blank is none.
export function tidyDetail(value: string): string | null {
  return tidyName(value) || null;
}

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

const CLIENT_COLUMNS =
  "id, name, flag, active, trade, service_area, owner_name, created_at, jobs_crm, jobs_intake, jobs_access";

// Alphabetical, as the switcher and the Clients list show them.
export async function listClients(): Promise<Client[]> {
  const { data, error } = await db().from("clients").select(CLIENT_COLUMNS);
  if (error) throw error;
  return ((data as Client[] | null) ?? []).sort((a, b) => a.name.localeCompare(b.name));
}

// Every company, a page at a time, as the numbers are: which Client a Facade phone and its
// ring-to belong to rests on them (#113).
export async function listCallSlingCompanies(): Promise<CallSlingCompany[]> {
  const companies = await readAll<CallSlingCompany>(
    "callsling_companies",
    "company_id, company_name, campaign_id, campaign_name, client_id",
    "company_id",
  );
  return companies.sort((a, b) => a.company_name.localeCompare(b.company_name));
}

// Why a name can't be saved, or null if it can. A name that differs only in case or spacing reads
// as the same Client (#29), and the database's unique index compares them the same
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
    .select(CLIENT_COLUMNS)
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

// Sets one business detail; blank clears it to "None yet". The database logs it in History.
export async function setBusinessDetail(input: {
  id: string;
  key: BusinessDetailKey;
  value: string;
}): Promise<void> {
  const { error } = await db()
    .from("clients")
    .update({ [input.key]: tidyDetail(input.value) })
    .eq("id", input.id);
  if (error) throw error;
}

// Marks a Client active or inactive. Nothing about its Messages changes: they are still captured
// and kept (#102, story 13). The database logs it in History.
export async function setClientActive(input: { id: string; active: boolean }): Promise<void> {
  const { error } = await db().from("clients").update({ active: input.active }).eq("id", input.id);
  if (error) throw error;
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

// Every number, a page at a time: a number's company here decides its Client on the config page,
// as in the database's view of ring-to numbers (#113), so a number past the first 1000 rows
// mustn't fall back to another company.
export function listCallSlingNumbers(): Promise<CallSlingNumber[]> {
  return readAll<CallSlingNumber>(
    "callsling_numbers",
    "tracking_number_id, phone_number, company_id, source",
    "tracking_number_id",
  );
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

// The switcher's Clients (#174): every Client with a connection, alphabetically, the ones #109
// marks inactive in their own group. A Client with no connection is left out; the agency Clients
// page still lists it.
export function switcherClients<T extends Pick<Client, "id" | "name" | "active">>(
  clients: T[],
  companies: Pick<CallSlingCompany, "client_id">[],
): { active: T[]; inactive: T[] } {
  const connected = connectedClientIds(companies);
  const listed = clients
    .filter((c) => connected.has(c.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  return {
    active: listed.filter((c) => c.active),
    inactive: listed.filter((c) => !c.active),
  };
}

// What typing in the switcher keeps (#174): a name holding every typed word, in any case. The
// switcher filters with this instead of the combobox's own fuzzy ranking, which reorders the
// options it keeps and so shifts the alphabetical order (review 3 of #181, F3).
export function switcherMatches(name: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const lower = name.toLowerCase();
  return words.every((w) => lower.includes(w));
}
