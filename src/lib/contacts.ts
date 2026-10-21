// A Client's contacts, read-only (#52, #53): its Facade emails with where each forwards today, its
// Own email and its Own phone, each marked ours or theirs and tagged with where it came from, and
// what it gets from Global (#56): the settings that apply to every Client. The rows are a dated
// copy of the Client Contacts page in royal-bully-ops, which stays the record until editing exists
// in the app. See supabase/migrations/*_client_contacts.sql and *_global_settings.sql.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// The generated Database types don't know this table yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

// Where a value from each origin is changed today. The Client Contacts page is private to Stefan.
export const CHANGE_AT = {
  "Client Contacts": "https://claude.ai/artifact/XfBHcA2MepXbJu3RLcwqKJ",
} as const;

export type ContactKind = "facade_email" | "own_email" | "own_phone";

export type ContactRow = {
  client_id: string;
  kind: ContactKind;
  value: string;
  forwards_to: string[];
  status: "confirmed" | "unconfirmed";
  client_contacts_version: number;
  client_contacts_date: string;
};

export type Contact = { value: string; forwardsTo: string[]; unconfirmed: boolean };

export type ContactField = {
  kind: ContactKind;
  label: string;
  // Royal Bully's (a Facade) or the Client's own.
  ownership: "ours" | "theirs";
  // Where the value came from, which is also where it is changed today.
  origin: "Client Contacts";
  // Empty is "none yet".
  contacts: Contact[];
};

// The Client Contacts version the copy was taken from: "v43, as of 18 Oct". null is nothing
// copied yet, for any Client.
export type AsOf = { version: number; date: string; label: string };

// The one row of Global settings, copied from Client Contacts with the contacts.
export type GlobalRow = {
  forward_to: string[];
  client_contacts_version: number;
  client_contacts_date: string;
};

// What applies to every Client. The global forward is set on each Facade on our server today, so
// the app shows it but doesn't send it. There is no spam check yet: no Message is filtered.
export type GlobalSettings = {
  // null is Global not copied yet.
  asOf: AsOf | null;
  // Empty is "none yet".
  forwardTo: string[];
  spamCheck: "not yet";
};

// What a page says about the copy it shows: "Copied from Client Contacts v43, as of 18 Oct."
export function copiedFrom(asOf: AsOf | null): string {
  return asOf
    ? `Copied from Client Contacts v${asOf.version}, as of ${asOf.label}.`
    : "Nothing copied from Client Contacts yet.";
}

export type ClientContactView = {
  asOf: AsOf | null;
  fields: ContactField[];
  // The same for every Client until per-Client exceptions exist (#52).
  fromGlobal: GlobalSettings;
};

const FIELDS: Omit<ContactField, "contacts">[] = [
  { kind: "facade_email", label: "Facade email", ownership: "ours", origin: "Client Contacts" },
  { kind: "own_email", label: "Own email", ownership: "theirs", origin: "Client Contacts" },
  { kind: "own_phone", label: "Own phone", ownership: "theirs", origin: "Client Contacts" },
];

export function globalSettings(row: GlobalRow | null): GlobalSettings {
  return {
    asOf: row && asOf(row),
    forwardTo: row?.forward_to ?? [],
    spamCheck: "not yet",
  };
}

export function clientContacts({
  rows,
  clientId,
  global,
}: {
  rows: ContactRow[];
  clientId: string;
  global: GlobalRow | null;
}): ClientContactView {
  // The copy is its newest version, for every Client at once: a refresh replaces a version's rows
  // whole (#52, story 26), so a contact an older version had and the newest lacks was removed.
  const newest = rows.reduce<ContactRow | null>(
    (best, r) => (!best || r.client_contacts_version > best.client_contacts_version ? r : best),
    null,
  );
  const clientRows = rows.filter(
    (r) =>
      r.client_id === clientId && r.client_contacts_version === newest?.client_contacts_version,
  );
  return {
    asOf: newest && asOf(newest),
    fields: FIELDS.map((field) => ({
      ...field,
      contacts: clientRows
        .filter((r) => r.kind === field.kind)
        // The table keeps no order, so they're listed by value.
        .sort((a, b) => a.value.localeCompare(b.value))
        .map((r) => ({
          value: r.value,
          forwardsTo: r.forwards_to,
          unconfirmed: r.status === "unconfirmed",
        })),
    })),
    fromGlobal: globalSettings(global),
  };
}

function asOf(copied: { client_contacts_version: number; client_contacts_date: string }): AsOf {
  return {
    version: copied.client_contacts_version,
    date: copied.client_contacts_date,
    label: dayMonth(copied.client_contacts_date),
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-10-18" reads "18 Oct", as Client Contacts dates itself. A calendar date, so no time zone.
function dayMonth(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]}`;
}

export async function listClientContacts(): Promise<ContactRow[]> {
  const { data, error } = await db()
    .from("client_contacts")
    .select(
      "client_id, kind, value, forwards_to, status, client_contacts_version, client_contacts_date",
    );
  if (error) throw error;
  return (data as ContactRow[] | null) ?? [];
}

// The one row, or null before Global is copied.
export async function getGlobalSettings(): Promise<GlobalRow | null> {
  const { data, error } = await db()
    .from("global_settings")
    .select("forward_to, client_contacts_version, client_contacts_date");
  if (error) throw error;
  return (data as GlobalRow[] | null)?.[0] ?? null;
}
