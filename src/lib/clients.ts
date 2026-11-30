import { supabase } from "@/integrations/supabase/client";
import type { Tables, TablesUpdate } from "@/integrations/supabase/types";
import { type JobsCrm, jobsCrmOf } from "@/lib/jobs-crm";
import { readAll } from "@/lib/read-all";

export type Client = JobsCrm & {
  id: string;
  name: string;
  flag: string | null;
  active: boolean;
  trade: string | null;
  service_area: string | null;
  owner_name: string | null;
  created_at: string;
};

export type BusinessDetailKey = "trade" | "service_area" | "owner_name";

const BUSINESS_DETAILS: { key: BusinessDetailKey; label: string }[] = [
  { key: "trade", label: "Trade" },
  { key: "service_area", label: "Service area" },
  { key: "owner_name", label: "Owner's name" },
];

export type BusinessDetail = {
  key: BusinessDetailKey;
  label: string;
  value: string | null;
  shown: string;
};

export function businessDetails(client: Client): BusinessDetail[] {
  return BUSINESS_DETAILS.map(({ key, label }) => {
    const value = client[key];
    return { key, label, value, shown: value ?? "None yet" };
  });
}

export function tidyDetail(value: string): string | null {
  const tidy = tidyName(value);
  return tidy === "" ? null : tidy;
}

// API calls carry a tracking number but no campaign.
export type CallSlingCompany = {
  company_id: string;
  company_name: string;
  campaign_id: string | null;
  campaign_name: string | null;
  client_id: string | null;
};

export type CallSlingNumber = {
  tracking_number_id: string;
  phone_number: string;
  company_id: string | null;
  source: string | null;
};

const CLIENT_COLUMNS =
  "id, name, flag, active, trade, service_area, owner_name, created_at, jobs_crm, jobs_intake, jobs_access";

function clientOf(row: Tables<"clients">): Client {
  return { ...row, ...jobsCrmOf(row) };
}

export async function listClients(): Promise<Client[]> {
  const { data, error } = await supabase.from("clients").select(CLIENT_COLUMNS);
  if (error) throw error;
  return data.map(clientOf).sort((a, b) => a.name.localeCompare(b.name));
}

export async function listCallSlingCompanies(): Promise<CallSlingCompany[]> {
  const companies = await readAll(
    () =>
      supabase
        .from("callsling_companies")
        .select("company_id, company_name, campaign_id, campaign_name, client_id"),
    "company_id",
  );
  return companies.sort((a, b) => a.company_name.localeCompare(b.company_name));
}

export function clientNameProblem(
  name: string,
  clients: Pick<Client, "id" | "name">[],
  except?: string,
): string | null {
  const wanted = tidyName(name);
  if (wanted === "") return "Type the Client's name.";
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
  const { data, error } = await supabase
    .from("clients")
    .insert({ name: tidyName(name) })
    .select(CLIENT_COLUMNS)
    .single();
  if (error) throw writeError(error, name);
  return clientOf(data);
}

export async function renameClient({ id, name }: { id: string; name: string }): Promise<void> {
  const { error } = await supabase
    .from("clients")
    .update({ name: tidyName(name) })
    .eq("id", id);
  if (error) throw writeError(error, name);
}

function businessDetailUpdate(
  key: BusinessDetailKey,
  value: string | null,
): TablesUpdate<"clients"> {
  switch (key) {
    case "trade":
      return { trade: value };
    case "service_area":
      return { service_area: value };
    case "owner_name":
      return { owner_name: value };
  }
}

export async function setBusinessDetail(input: {
  id: string;
  key: BusinessDetailKey;
  value: string;
}): Promise<void> {
  const { error } = await supabase
    .from("clients")
    .update(businessDetailUpdate(input.key, tidyDetail(input.value)))
    .eq("id", input.id);
  if (error) throw error;
}

export async function setClientActive(input: { id: string; active: boolean }): Promise<void> {
  const { error } = await supabase
    .from("clients")
    .update({ active: input.active })
    .eq("id", input.id);
  if (error) throw error;
}

// The database's unique name is the last word, for a Client added elsewhere since the list loaded.
function writeError(error: { code?: string; message: string }, name: string): Error {
  if (error.code === "23505") return new Error(`There's already a Client named ${tidyName(name)}.`);
  return new Error(error.message);
}

export async function linkCallSlingCompany(companyId: string, clientId: string | null) {
  const { error } = await supabase
    .from("callsling_companies")
    .update({ client_id: clientId })
    .eq("company_id", companyId);
  if (error) throw error;
}

export async function addCallSlingCompany(company: CallSlingCompany) {
  const { error } = await supabase.from("callsling_companies").insert(company);
  if (error) throw error;
}

export function listCallSlingNumbers(): Promise<CallSlingNumber[]> {
  return readAll(
    () =>
      supabase
        .from("callsling_numbers")
        .select("tracking_number_id, phone_number, company_id, source"),
    "tracking_number_id",
  );
}

// An upsert: the database's trigger may not have added the number's row.
export async function setSourceLabel({
  trackingNumberId,
  phoneNumber,
  source,
}: {
  trackingNumberId: string;
  phoneNumber: string;
  source: string;
}) {
  const { error } = await supabase.from("callsling_numbers").upsert(
    {
      tracking_number_id: trackingNumberId,
      phone_number: phoneNumber,
      source: tidyDetail(source),
    },
    { onConflict: "tracking_number_id" },
  );
  if (error) throw error;
}

export function connectedClientIds(companies: Pick<CallSlingCompany, "client_id">[]): Set<string> {
  return new Set(
    companies.flatMap((c) => (c.client_id === null || c.client_id === "" ? [] : [c.client_id])),
  );
}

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

// cmdk's fuzzy ranking reorders the options it keeps.
export function switcherMatches(name: string, query: string): boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const lower = name.toLowerCase();
  return words.every((w) => lower.includes(w));
}
