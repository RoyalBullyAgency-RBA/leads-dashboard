// A Client's contacts, read-only (#52, #53): its Facade emails with where each forwards today, its
// Own email, its Facade phones and its Own phone, each marked ours or theirs and tagged with where
// it came from, and what it gets from Global (#56): the settings that apply to every Client. The
// Facade emails and their forwards, and the Global forward, are read from cPanel on our servers
// by Claude's data step (#122), which writes them straight to the database. Own email and Own
// phone start empty; where they are filled from is to be discussed (Stefan, 2026-10-29). The
// Client's config in the app takes over from here (#102). See supabase/migrations/
// *_client_contacts.sql, *_global_settings.sql and *_contacts_from_server_read.sql. Facade phones
// aren't read (#55): they are the tracking numbers routing has seen in deliveries for the Client's
// CallSling companies, so they mirror CallSling.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { CallSlingCompany } from "@/lib/clients";
import type { SeenNumber } from "@/lib/routing";

// The generated Database types don't know this table yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

export type ContactKind = "facade_email" | "own_email" | "facade_phone" | "own_phone";

export type ContactRow = {
  client_id: string;
  // Facade phones come from CallSling, never from the server read.
  kind: Exclude<ContactKind, "facade_phone">;
  value: string;
  forwards_to: string[];
  status: "confirmed" | "unconfirmed";
  // Where the row came from and the day: only the server read so far.
  origin: "server read";
  origin_date: string;
};

export type Contact = { value: string; forwardsTo: string[]; unconfirmed: boolean };

export type ContactField = {
  kind: ContactKind;
  label: string;
  // Royal Bully's (a Facade) or the Client's own.
  ownership: "ours" | "theirs";
  // Where the values came from: "Server read, 29 Oct", or "CallSling" for the phones. null is
  // nothing stored for the field yet.
  origin: string | null;
  // What the field says with no contacts: "No CallSling" for the phones of a Client with no
  // CallSling company, else "None yet".
  empty: "None yet" | "No CallSling";
  contacts: Contact[];
};

// The day of the server read: "29 Oct". null is nothing read yet, for any Client.
export type AsOf = { date: string; label: string };

// The one row of Global settings, read from our servers with the contacts.
export type GlobalRow = {
  forward_to: string[];
  origin: "server read";
  origin_date: string;
};

// What applies to every Client. The global forward is set on each Facade on our server today, so
// the app shows it but doesn't send it. There is no spam check yet: no Message is filtered.
export type GlobalSettings = {
  // null is Global not read yet.
  asOf: AsOf | null;
  // "Server read, 29 Oct", or null before the read.
  origin: string | null;
  // Empty is "none yet".
  forwardTo: string[];
  spamCheck: "not yet";
};

// What a page says about the read it shows: "Read from our servers on 29 Oct.", or "None yet."
// before any row is filled in, since filling each Client's facts is its own effort (#130).
export function readFrom(asOf: AsOf | null): string {
  return asOf ? `Read from our servers on ${asOf.label}.` : "None yet.";
}

export type ClientContactView = {
  asOf: AsOf | null;
  fields: ContactField[];
  // The same for every Client until per-Client exceptions exist (#52).
  fromGlobal: GlobalSettings;
};

const FIELDS: Omit<ContactField, "contacts" | "empty" | "origin">[] = [
  { kind: "facade_email", label: "Facade email", ownership: "ours" },
  { kind: "own_email", label: "Own email", ownership: "theirs" },
  { kind: "facade_phone", label: "Facade phone", ownership: "ours" },
  { kind: "own_phone", label: "Own phone", ownership: "theirs" },
];

export function globalSettings(row: GlobalRow | null): GlobalSettings {
  const read = row && asOf(row.origin_date);
  return {
    asOf: read,
    origin: read && serverRead(read),
    forwardTo: row?.forward_to ?? [],
    spamCheck: "not yet",
  };
}

export function clientContacts({
  rows,
  clientId,
  global,
  companies,
  seenNumbers,
}: {
  rows: ContactRow[];
  clientId: string;
  global: GlobalRow | null;
  // Every CallSling company with its link, and every number routing has seen in a delivery.
  companies: CallSlingCompany[];
  seenNumbers: SeenNumber[];
}): ClientContactView {
  const clientRows = rows.filter((r) => r.client_id === clientId);
  const linked = new Set(
    companies.filter((c) => c.client_id === clientId).map((c) => c.company_id),
  );
  // A number routing saw under two of the Client's companies is still one Facade phone.
  const phones = [
    ...new Set(seenNumbers.filter((n) => linked.has(n.companyId)).map((n) => n.phoneNumber)),
  ];
  // A field's values and where they came from, taken from the same place.
  const valuesOf = (kind: ContactKind): Pick<ContactField, "contacts" | "origin"> => {
    if (kind === "facade_phone")
      return {
        contacts: phones.map((value) => ({ value, forwardsTo: [], unconfirmed: false })),
        origin: "CallSling",
      };
    const kindRows = clientRows.filter((r) => r.kind === kind);
    const read = newestDate(kindRows);
    return {
      contacts: kindRows.map((r) => ({
        value: r.value,
        forwardsTo: r.forwards_to,
        unconfirmed: r.status === "unconfirmed",
      })),
      origin: read && serverRead(read),
    };
  };
  return {
    // A read replaces every row at once, so the newest date is the read the page shows.
    asOf: newestDate(rows),
    fields: FIELDS.map((field) => {
      const { contacts, origin } = valuesOf(field.kind);
      return {
        ...field,
        origin,
        empty: field.kind === "facade_phone" && linked.size === 0 ? "No CallSling" : "None yet",
        // The table keeps no order, so they're listed by value.
        contacts: contacts.sort((a, b) => a.value.localeCompare(b.value)),
      };
    }),
    fromGlobal: globalSettings(global),
  };
}

// The newest day among the rows, or null for none. ISO dates sort as text.
function newestDate(rows: ContactRow[]): AsOf | null {
  const newest = rows.reduce<string | null>(
    (best, r) => (!best || r.origin_date > best ? r.origin_date : best),
    null,
  );
  return newest === null ? null : asOf(newest);
}

function asOf(date: string): AsOf {
  return { date, label: dayMonth(date) };
}

// The tag beside a value read from our servers: "Server read, 29 Oct".
function serverRead(read: AsOf): string {
  return `Server read, ${read.label}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "2026-10-29" reads "29 Oct". A calendar date, so no time zone.
function dayMonth(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${day} ${MONTHS[(month ?? 1) - 1]}`;
}

export async function listClientContacts(): Promise<ContactRow[]> {
  const { data, error } = await db()
    .from("client_contacts")
    .select("client_id, kind, value, forwards_to, status, origin, origin_date");
  if (error) throw error;
  return (data as ContactRow[] | null) ?? [];
}

// The one row, or null before Global is read.
export async function getGlobalSettings(): Promise<GlobalRow | null> {
  const { data, error } = await db()
    .from("global_settings")
    .select("forward_to, origin, origin_date");
  if (error) throw error;
  return (data as GlobalRow[] | null)?.[0] ?? null;
}
