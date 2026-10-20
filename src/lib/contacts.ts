// A Client's contacts, read-only (#52, #53): its Facade emails with where each forwards today, its
// Own email and its Own phone, each marked ours or theirs and tagged with where it came from. The
// rows are a dated copy of the Client Contacts page in royal-bully-ops, which stays the record
// until editing exists in the app. See supabase/migrations/*_client_contacts.sql.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// The generated Database types don't know this table yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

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

export type ClientContactView = { asOf: AsOf | null; fields: ContactField[] };

const FIELDS: Omit<ContactField, "contacts">[] = [
  { kind: "facade_email", label: "Facade email", ownership: "ours", origin: "Client Contacts" },
  { kind: "own_email", label: "Own email", ownership: "theirs", origin: "Client Contacts" },
  { kind: "own_phone", label: "Own phone", ownership: "theirs", origin: "Client Contacts" },
];

export function clientContacts({
  rows,
  clientId,
}: {
  rows: ContactRow[];
  clientId: string;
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
    asOf: newest && {
      version: newest.client_contacts_version,
      date: newest.client_contacts_date,
      label: dayMonth(newest.client_contacts_date),
    },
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
