// A Client's contacts (#52, #53): its Facade emails with where each forwards today, its Own email,
// its Facade phones and its Own phone, each marked ours or theirs and tagged with where it came
// from, and what it gets from Global (#56): the settings that apply to every Client. The Facade
// emails and their forwards, and the Global forward, are read from cPanel on our servers by
// Claude's data step (#122), which writes them straight to the database. Own email and Own phone
// start empty and are edited on the config page (#108); where they are first filled from is to be
// discussed (2026-10-29). Every change to a Client's config is in its History, which the
// database writes (#108). The Client's config in the app takes over from here (#102). See
// supabase/migrations/*_client_contacts.sql, *_global_settings.sql, *_contacts_from_server_read.sql
// and *_config_history.sql. Facade phones aren't read from our servers (#110): they are every
// tracking number CallSling's API lists for the Client's CallSling companies, active or inactive,
// so they mirror CallSling. Where each one rings is typed on the config page (#113), since
// CallSling's API can't tell us, and checked against the Client's Own phones.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { readAll } from "@/lib/read-all";
import type { StoredApiRow } from "@/lib/callsling";
import type { CallSlingCompany, CallSlingNumber } from "@/lib/clients";
import { trackingNumbersOf } from "@/lib/messages";
import type { SeenNumber } from "@/lib/routing";
import { WHERE_SHOWN_KINDS, byPlace, sourceName, type WhereShownRow } from "@/lib/where-shown";

// The generated Database types don't know this table yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

export type ContactKind = "facade_email" | "own_email" | "facade_phone" | "own_phone";

export type ContactRow = {
  id: string;
  client_id: string;
  // Facade phones come from CallSling, never from the server read.
  kind: Exclude<ContactKind, "facade_phone">;
  value: string;
  forwards_to: string[];
  status: "confirmed" | "unconfirmed";
  // Where the row came from and the day: the server read, or typed in the app.
  origin: "server read" | "app";
  origin_date: string;
};

// The fields the config page edits (#108); the others are read from our servers or CallSling.
export type OwnKind = "own_email" | "own_phone";
const OWN_KINDS: ContactKind[] = ["own_email", "own_phone"];

export type Contact = {
  // A contact in a field edited here, which changing or removing it needs.
  id?: string;
  value: string;
  forwardsTo: string[];
  unconfirmed: boolean;
  // A Facade phone's place in CallSling; only Facade phones have one.
  callsling?: CallSlingPlace;
  // Where a Facade phone rings; only Facade phones the database has as this Client's have one.
  ringTo?: RingTo;
};

// A Facade phone with where it rings, typed on the config page (#113), as the database's
// facade_phone_ring_tos_by_client gives it (supabase/migrations/*_facade_phone_ring_to.sql): each
// number the numbers table has, with the Client its company is linked to now. That view is the
// one place a ring-to's Client is decided; History and Health read it too (review of #152). Null
// is not set, a cleared one included.
export type RingToRow = {
  tracking_number_id: string;
  client_id: string;
  phone_number: string;
  ring_to: string | null;
};

// Where a Facade phone rings, and how that compares with the Client's Own phones (#102, story 30).
export type RingTo = { value: string | null; check: "matches" | "differs" | "not set" };

// Where a Facade phone sits in CallSling (#110): its campaign and company, and whether it still
// rings. A number seen only in a delivery isn't listed, and has no status until CallSling's daily
// read lists it; a listed one has none only if CallSling gave none.
// Campaign and company are kept by ID, since two of them can share a name (Art Electric & HVAC's
// companies do).
type Named = { id: string; name: string };

export type CallSlingPlace = {
  trackingNumberId: string;
  campaign: Named | null;
  company: Named;
  listed: boolean;
  status: "active" | "inactive" | null;
};

export type ContactField = {
  kind: ContactKind;
  label: string;
  // Royal Bully's (a Facade) or the Client's own.
  ownership: "ours" | "theirs";
  // Added, changed and removed on the config page: Own email and Own phone (#108).
  editable: boolean;
  // Where the values came from: "Server read, 29 Oct", "CallSling" for the phones, or "Edited
  // here" for a field the page edits. null is nothing read for the field yet.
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

const FIELDS: Omit<ContactField, "contacts" | "empty" | "origin" | "editable">[] = [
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
  apiRows,
  numbers,
  seenNumbers,
  ringTos,
}: {
  rows: ContactRow[];
  clientId: string;
  global: GlobalRow | null;
  // Every CallSling company with its link; the stored API rows, whose tracking numbers and
  // campaigns are read; the numbers table, which gives routing each number's company; and every
  // number routing has seen in a delivery.
  companies: CallSlingCompany[];
  apiRows: StoredApiRow[];
  numbers: CallSlingNumber[];
  seenNumbers: SeenNumber[];
  // Every Facade phone the database gives a Client, with where it rings.
  ringTos: RingToRow[];
}): ClientContactView {
  const clientRows = rows.filter((r) => r.client_id === clientId);
  const linked = new Map(
    companies.filter((c) => c.client_id === clientId).map((c) => [c.company_id, c]),
  );
  // A field's values and where they came from, taken from the same place.
  const valuesOf = (kind: ContactKind): Pick<ContactField, "contacts" | "origin"> => {
    if (kind === "facade_phone") {
      const ownPhones = clientRows.filter((r) => r.kind === "own_phone").map((r) => r.value);
      // Where a number rings is shown, and can be typed, only where the database has it as this
      // Client's, so the page, History and Health never put it at different Clients (review of
      // #152, F1, F3 and F4). A number the numbers table doesn't have yet has none until it does.
      const ringToOf = new Map(
        ringTos.filter((r) => r.client_id === clientId).map((r) => [r.tracking_number_id, r]),
      );
      const contacts = facadePhones(linked, apiRows, numbers, seenNumbers).map((c) => {
        const row = ringToOf.get(c.callsling!.trackingNumberId);
        if (!row) return c;
        return { ...c, ringTo: { value: row.ring_to, check: ringToCheck(row.ring_to, ownPhones) } };
      });
      return { contacts, origin: "CallSling" };
    }
    const kindRows = clientRows.filter((r) => r.kind === kind);
    if (OWN_KINDS.includes(kind))
      return {
        contacts: kindRows.map((r) => ({
          id: r.id,
          value: r.value,
          forwardsTo: [],
          unconfirmed: r.status === "unconfirmed",
        })),
        origin: "Edited here",
      };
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
    // A read replaces every row at once, so the newest date is the read the page shows. What was
    // typed in the app isn't a read.
    asOf: newestDate(rows.filter((r) => r.origin === "server read")),
    fields: FIELDS.map((field) => {
      const { contacts, origin } = valuesOf(field.kind);
      return {
        ...field,
        editable: OWN_KINDS.includes(field.kind),
        origin,
        empty: field.kind === "facade_phone" && linked.size === 0 ? "No CallSling" : "None yet",
        // The table keeps no order, so they're listed by value, and phones under their campaign
        // and company first.
        contacts: contacts.sort(
          (a, b) =>
            byName(a.callsling?.campaign, b.callsling?.campaign) ||
            byName(a.callsling?.company, b.callsling?.company) ||
            a.value.localeCompare(b.value),
        ),
      };
    }),
    fromGlobal: globalSettings(global),
  };
}

// By name, then ID, so two of one name stay apart; none first.
function byName(a: Named | null | undefined, b: Named | null | undefined): number {
  return (a?.name ?? "").localeCompare(b?.name ?? "") || (a?.id ?? "").localeCompare(b?.id ?? "");
}

// The Client's Facade phones: each tracking number CallSling's API lists, whose company is one of
// the Client's, so a number belongs to one Client at most. Its company is followed as routing
// follows an API call's (src/lib/routing.ts): the numbers table's, else the one CallSling lists.
// A number seen in a delivery but not yet in the API rows is listed too, by the numbers table's
// company if it has one, else its newest call's. A webhook call is routed by the company its own
// delivery names, so if CallSling moves a number, its earlier calls stay with their Client.
function facadePhones(
  linked: Map<string, CallSlingCompany>,
  apiRows: StoredApiRow[],
  numbers: CallSlingNumber[],
  seenNumbers: SeenNumber[],
): Contact[] {
  const companyOfNumber = new Map(numbers.map((n) => [n.tracking_number_id, n.company_id]));
  const listed = trackingNumbersOf(apiRows);
  const fromApi = listed.flatMap((n): Contact[] => {
    const companyId = companyOfNumber.get(n.trackingNumberId) ?? n.companyId;
    const company = companyId ? linked.get(companyId) : undefined;
    if (!company) return [];
    return [
      phone(n.phoneNumber, {
        trackingNumberId: n.trackingNumberId,
        campaign: n.campaign,
        company: { id: company.company_id, name: company.company_name },
        listed: true,
        status: n.status,
      }),
    ];
  });
  const inApi = new Set(listed.map((n) => n.trackingNumberId));
  const onlyDelivered = seenNumbers.flatMap((n): Contact[] => {
    if (inApi.has(n.trackingNumberId)) return [];
    const companyId = companyOfNumber.get(n.trackingNumberId) ?? n.companyId;
    const company = linked.get(companyId);
    if (!company) return [];
    // The campaign routing found with the calls, unless the numbers table moved it to another
    // company, whose own campaign is shown then.
    const campaign =
      companyId === n.companyId
        ? n.campaignId && n.campaignName && { id: n.campaignId, name: n.campaignName }
        : company.campaign_id &&
          company.campaign_name && { id: company.campaign_id, name: company.campaign_name };
    return [
      phone(n.phoneNumber, {
        trackingNumberId: n.trackingNumberId,
        campaign: campaign || null,
        company: { id: company.company_id, name: company.company_name },
        listed: false,
        status: null,
      }),
    ];
  });
  return [...fromApi, ...onlyDelivered];
}

function phone(value: string, callsling: CallSlingPlace): Contact {
  return { value, forwardsTo: [], unconfirmed: false, callsling };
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

// Why an Own email or Own phone can't be saved as typed, or null if it can. `others` is the
// field's contacts; `changing` is the one being changed, which may keep its value.
export function ownContactProblem(
  kind: OwnKind,
  value: string,
  others: Contact[],
  changing?: string,
): string | null {
  const typed = value.trim();
  const email = kind === "own_email";
  if (!typed) return email ? "Type an email address." : "Type a phone number.";
  if (email && !isEmailAddress(typed)) return "That isn't an email address.";
  if (!email && digits(typed).length < 10) return "A phone number needs at least 10 digits.";
  // Emails ignoring case, numbers by their digits, as the ring-to check will compare them (#102).
  const key = (v: string) => (email ? v.trim().toLowerCase() : digits(v));
  const taken = others.some((c) => c.id !== changing && key(c.value) === key(typed));
  return taken ? `${email ? "Own email" : "Own phone"} already has ${typed}.` : null;
}

export function digits(value: string): string {
  return value.replace(/\D/g, "");
}

// A phone number's digits without the US country code, so "+1 214 555 0100", as CallSling writes
// numbers, is "(214) 555-0100" as staff type it. The database's check compares the same way
// (public.phone_digits, *_facade_phone_ring_to.sql).
function nationalDigits(value: string): string {
  return digits(value).replace(/^1(\d{10})$/, "$1");
}

// A ring-to number against the Client's Own phones, by digits only (#102): it matches one of
// them, differs from every one (a Client with no Own phone yet has none to match), or isn't set.
export function ringToCheck(ringTo: string | null, ownPhones: string[]): RingTo["check"] {
  if (ringTo === null) return "not set";
  const ringing = nationalDigits(ringTo);
  return ownPhones.some((p) => nationalDigits(p) === ringing) ? "matches" : "differs";
}

// Why a ring-to number can't be saved as typed, or null if it can: a phone number, as an Own phone
// is. Empty clears it.
export function ringToProblem(value: string): string | null {
  const typed = value.trim();
  return typed && digits(typed).length < 10 ? "A phone number needs at least 10 digits." : null;
}

// A Client's domains (#111, spec #102 stories 8, 40-43), edited on its config page: each one's
// role, who owns it, who controls its DNS and where its mail is hosted, so staff know who to ask
// before changing one. A domain belongs to one Client. See *_client_domains.sql.
export type DomainRole = "client_site" | "facade_domain" | "both";
// Royal Bully, the Client, or another company, named; null is not known yet.
export type DomainParty = "royal_bully" | "client" | "other";

export type DomainRow = {
  id: string;
  client_id: string;
  // Lowercase, as the database keeps it: "flyingcow.example".
  name: string;
  role: DomainRole;
  owner: DomainParty | null;
  owner_company: string | null;
  dns_control: DomainParty | null;
  dns_company: string | null;
  mail_host: DomainParty | null;
  mail_company: string | null;
};

export type DomainView = {
  row: DomainRow;
  name: string;
  // "Client site", "Facade domain" or "Client site and Facade domain".
  role: string;
  // Mail to any address at a Facade domain is kept (#102, story 37), so it is always on for one,
  // and a domain that is only a Client site has none.
  catchAll: "on" | null;
  // "Royal Bully", "the Client", the company named, or "None yet".
  owner: string;
  dnsControl: string;
  mailHost: string;
};

export const DOMAIN_ROLES: Record<DomainRole, string> = {
  client_site: "Client site",
  facade_domain: "Facade domain",
  both: "Client site and Facade domain",
};

// The Client's domains by name, and its Client sites: the domains with a Client-site role.
export function clientDomains(
  rows: DomainRow[],
  clientId: string,
): { domains: DomainView[]; clientSites: string[] } {
  const domains = rows
    .filter((r) => r.client_id === clientId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((row) => ({
      row,
      name: row.name,
      role: DOMAIN_ROLES[row.role],
      catchAll: row.role === "client_site" ? null : ("on" as const),
      owner: partyLabel(row.owner, row.owner_company),
      dnsControl: partyLabel(row.dns_control, row.dns_company),
      mailHost: partyLabel(row.mail_host, row.mail_company),
    }));
  return {
    domains,
    clientSites: domains.filter((d) => d.row.role !== "facade_domain").map((d) => d.name),
  };
}

// "Royal Bully", "the Client" and "none yet", whatever the case or spacing, as the database
// refuses them for another company.
function isFixedChoice(company: string): boolean {
  return ["royal bully", "the client", "none yet"].includes(
    company.trim().replace(/\s+/g, " ").toLowerCase(),
  );
}

function partyLabel(party: DomainParty | null, company: string | null): string {
  if (party === "royal_bully") return "Royal Bully";
  if (party === "client") return "the Client";
  if (party === "other") return company ?? "another company";
  return "None yet";
}

// Where a Facade phone is shown (#112): each place, its Source, and two flags, worked out here and
// never stored, that warn and never stop a save (#102, stories 26-28).
export type ShownPlace = {
  row: WhereShownRow;
  // "Client site flyingcow.com", "Ad: Spring mailer", or somewhere else by its name, "Van wrap".
  place: string;
};

export type NumberShown = {
  places: ShownPlace[];
  // The places as one Source, or the number itself when it is shown nowhere.
  source: string;
  // "Shown in two places"; "On another Client's site: nusunn.com, Nu Sunn's".
  flags: string[];
};

export function whereShown({
  trackingNumberId,
  phone,
  rows,
  domains,
  clients,
  clientId,
}: {
  trackingNumberId: string;
  phone: string;
  // Every number's entries, and every Client's domains and names.
  rows: WhereShownRow[];
  domains: DomainRow[];
  clients: { id: string; name: string }[];
  clientId: string;
}): NumberShown {
  const mine = rows.filter((r) => r.tracking_number_id === trackingNumberId).sort(byPlace);
  const domainOf = new Map(domains.map((d) => [d.id, d]));
  const flags = mine.length >= 2 ? ["Shown in two places"] : [];
  for (const row of mine) {
    const site = row.domain_id ? domainOf.get(row.domain_id) : undefined;
    if (row.kind !== "client_site" || !site || site.client_id === clientId) continue;
    const holder = clients.find((c) => c.id === site.client_id)?.name ?? "another Client";
    flags.push(`On another Client's site: ${site.name}, ${holder}'s`);
  }
  return {
    places: mine.map((row) => ({ row, place: placeText(row, domainOf) })),
    source: sourceName(mine) ?? phone,
    flags,
  };
}

// A place as the page shows it: as History writes it (*_where_shown.sql), except somewhere else,
// which the page names by its note alone ("Van wrap") and History as "Somewhere else: Van wrap".
function placeText(row: WhereShownRow, domainOf: Map<string, DomainRow>): string {
  if (row.kind === "other") return row.note ?? WHERE_SHOWN_KINDS.other;
  const domain = row.domain_id ? domainOf.get(row.domain_id)?.name : undefined;
  const place = domain ? `${WHERE_SHOWN_KINDS[row.kind]} ${domain}` : WHERE_SHOWN_KINDS[row.kind];
  return row.note ? `${place}: ${row.note}` : place;
}

// What the config page writes for a domain: everything but its Client and id.
export type DomainInput = Omit<DomainRow, "id" | "client_id">;

// A new domain: a Client site, with nobody known yet.
export const EMPTY_DOMAIN: DomainInput = {
  name: "",
  role: "client_site",
  owner: null,
  owner_company: null,
  dns_control: null,
  dns_company: null,
  mail_host: null,
  mail_company: null,
};

// The name as the database keeps it: lowercase, with no scheme, path or trailing dot, so
// "https://FlyingCow.example/" is "flyingcow.example".
export function domainName(typed: string): string {
  return typed
    .trim()
    .toLowerCase()
    .replace(/^[a-z]+:\/\//, "")
    .replace(/[/?#].*$/, "")
    .replace(/\.$/, "");
}

// The same pattern the database checks.
const DOMAIN = /^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]([a-z0-9-]*[a-z0-9])?$/;

// Each "who" of a domain: its column, the column naming another company, what the page asks, and
// what that company does.
export const DOMAIN_PARTIES = [
  { party: "owner", company: "owner_company", question: "Who owns it", what: "owns it" },
  {
    party: "dns_control",
    company: "dns_company",
    question: "Who controls its DNS",
    what: "controls its DNS",
  },
  {
    party: "mail_host",
    company: "mail_company",
    question: "Where its mail is hosted",
    what: "hosts its mail",
  },
] as const;

// Why a domain can't be saved as typed, or null if it can. A name is the Client's alone (#102,
// story 43), so one another Client has is refused naming it. `rows` is every Client's domains;
// `changing` is the one being changed, which may keep its name.
export function domainProblem(
  input: DomainInput,
  rows: DomainRow[],
  clients: { id: string; name: string }[],
  clientId: string,
  changing?: string,
): string | null {
  const name = domainName(input.name);
  if (!name) return "Type a domain name.";
  if (!DOMAIN.test(name)) return "That isn't a domain name, such as flyingcow.com.";
  const taken = rows.find((r) => r.id !== changing && r.name === name);
  if (taken) {
    const holder = clients.find((c) => c.id === taken.client_id)?.name ?? "another Client";
    return `${name} is already ${holder}'s domain.`;
  }
  const unnamed = DOMAIN_PARTIES.find(
    ({ party, company }) => input[party] === "other" && !input[company]?.trim(),
  );
  if (unnamed) return `Name the company that ${unnamed.what}.`;
  // History says another company by its name, so it can't read as a fixed choice (review 1, F1).
  const fixed = DOMAIN_PARTIES.map(({ party, company }) =>
    input[party] === "other" ? input[company]!.trim() : "",
  ).find((company) => isFixedChoice(company));
  return fixed ? `${fixed} is one of the choices: pick it instead of Another company.` : null;
}

// One @ with a dot after it, and no spaces, as the database checks a recipient's (#115).
export function isEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

// One entry of a Client's History, or Global's, as the database's triggers write it
// (supabase/migrations/*_config_history.sql, *_global_recipients.sql).
export type ConfigChangeRow = {
  id: number;
  // null is Global's (#115).
  client_id: string | null;
  table_name: string;
  row_id: string | null;
  // A column, or a contact's kind; none for a server read.
  field: string | null;
  change: "added" | "changed" | "removed" | "server read";
  before: string | null;
  // A server read's is the day it read.
  after: string | null;
  // The signed-in user's email; null for a change made outside the app.
  changed_by: string | null;
  changed_at: string;
};

export type HistoryEntry = {
  id: number;
  at: string;
  who: string | null;
  // "Own email changed from a to b".
  what: string;
};

// What each logged field is called: a contact's kind as its field is, and the rest.
const FIELD_LABELS: Record<string, string> = {
  ...Object.fromEntries(FIELDS.map((f) => [f.kind, f.label])),
  forwards_to: "Facade email forwarding",
  status: "Status",
  name: "Name",
  flag: "Flag",
  trade: "Trade",
  service_area: "Service area",
  owner_name: "Owner's name",
  callsling_company: "CallSling company",
  ring_to: "Ring-to number",
  domain: "Domain",
  domain_role: "Domain role",
  domain_owner: "Domain owner",
  domain_dns: "Domain DNS control",
  domain_mail: "Domain mail host",
  where_shown: "Where shown",
  jobs_crm: "Jobs CRM",
  jobs_intake: "How Jobs come in",
  jobs_access: "Our access to the Jobs CRM",
};
// A field another table logs under a name already taken above, by table and field.
const TABLE_FIELD_LABELS: Record<string, string> = {
  "recipients.recipient": "Recipient",
  "recipients.name": "Recipient name",
  "recipients.how": "Recipient reached by",
  "recipients.address": "Recipient address",
  "recipients.channels": "Recipient Channels",
  "recipients.switched_on": "Recipient on or off",
  "global_recipients_off.from_global": "From Global",
};

// A Client's History, or Global's for null, newest first; two entries of one moment in the order
// they were written.
export function configHistory(rows: ConfigChangeRow[], clientId: string | null): HistoryEntry[] {
  return rows
    .filter((r) => r.client_id === clientId)
    .sort((a, b) => b.changed_at.localeCompare(a.changed_at) || b.id - a.id)
    .map((r) => ({ id: r.id, at: r.changed_at, who: r.changed_by, what: changeText(r) }));
}

function changeText({ table_name, field, change, before, after }: ConfigChangeRow): string {
  if (change === "server read") return `Read from our servers, ${dayMonth(after ?? "")}`;
  if (table_name === "clients" && field === "name" && change === "added")
    return `Added as a Client named ${after}`;
  // The database logs a key as "set" or "removed", never the key itself (#118).
  if (field === "jobs_crm_key") return `Jobs CRM key ${change === "removed" ? "removed" : "set"}`;
  // The database logs whether a Client is active as "active" or "inactive" (#109).
  if (table_name === "clients" && field === "active")
    return after === "inactive" ? "Marked inactive" : "Marked active";
  const label =
    TABLE_FIELD_LABELS[`${table_name}.${field}`] ?? FIELD_LABELS[field ?? ""] ?? field ?? "Config";
  if (change === "added") return `${label} added: ${after}`;
  if (change === "removed") return `${label} removed: ${before}`;
  if (before === null) return `${label} set to ${after}`;
  if (after === null) return `${label} cleared, was ${before}`;
  return `${label} changed from ${before} to ${after}`;
}

// Every Client's contacts, a page at a time: a Facade phone's ring-to is checked against its
// Client's Own phones among them (#113).
export function listClientContacts(): Promise<ContactRow[]> {
  return readAll<ContactRow>(
    "client_contacts",
    "id, client_id, kind, value, forwards_to, status, origin, origin_date",
    "id",
  );
}

// The database fills in the rest: typed in the app, today, confirmed. Its trigger logs each
// change in the Client's History.
export async function addOwnContact(input: { clientId: string; kind: OwnKind; value: string }) {
  const { error } = await db()
    .from("client_contacts")
    .insert({ client_id: input.clientId, kind: input.kind, value: input.value.trim() });
  if (error) throw error;
}

export async function changeOwnContact(input: { id: string; value: string }) {
  const { error } = await db()
    .from("client_contacts")
    .update({ value: input.value.trim() })
    .eq("id", input.id);
  if (error) throw error;
}

export async function removeOwnContact(id: string) {
  const { error } = await db().from("client_contacts").delete().eq("id", id);
  if (error) throw error;
}

// Every Client's domains, since a name is checked against all of them (#111). The database returns
// at most 1000 rows per request (review 1, F2), so they're read a page at a time, each page the
// domains after the last id read: a domain removed meanwhile can't make the read skip one it
// hasn't reached, as a page by position would (review 2, F4).
export async function listClientDomains(): Promise<DomainRow[]> {
  const page = 1000;
  const all: DomainRow[] = [];
  for (let after: string | null = null; ;) {
    let query = db()
      .from("client_domains")
      .select(
        "id, client_id, name, role, owner, owner_company, dns_control, dns_company, mail_host, mail_company",
      )
      .order("id", { ascending: true })
      .limit(page);
    if (after !== null) query = query.gt("id", after);
    const { data, error } = await query;
    if (error) throw error;
    const rows = (data as DomainRow[] | null) ?? [];
    all.push(...rows);
    if (rows.length < page) return all;
    after = rows[rows.length - 1]!.id;
  }
}

// The name as the database keeps it, and no company for a "who" that isn't another company. Its
// trigger logs each change in the Client's History.
function domainColumns(input: DomainInput): DomainInput {
  const columns: DomainInput = { ...EMPTY_DOMAIN, name: domainName(input.name), role: input.role };
  for (const { party, company } of DOMAIN_PARTIES) {
    columns[party] = input[party];
    columns[company] = input[party] === "other" ? (input[company]?.trim() ?? null) : null;
  }
  return columns;
}

export async function addDomain(input: { clientId: string; domain: DomainInput }) {
  const { error } = await db()
    .from("client_domains")
    .insert({ client_id: input.clientId, ...domainColumns(input.domain) });
  if (error) throw error;
}

export async function changeDomain(input: { id: string; domain: DomainInput }) {
  const { error } = await db()
    .from("client_domains")
    .update(domainColumns(input.domain))
    .eq("id", input.id);
  if (error) throw error;
}

export async function removeDomain(id: string) {
  const { error } = await db().from("client_domains").delete().eq("id", id);
  if (error) throw error;
}

// A Client's History, or Global's for null (#115), newest first (#108), a page at a time like the
// deliveries: the database returns at most 1000 rows per request. An entry logged mid-read shifts
// the pages down, so a row can come back twice; keyed by id, it is kept once.
export async function listConfigChanges(clientId: string | null): Promise<ConfigChangeRow[]> {
  const page = 1000;
  const all = new Map<number, ConfigChangeRow>();
  for (let from = 0; ; from += page) {
    const read = db()
      .from("config_changes")
      .select(
        "id, client_id, table_name, row_id, field, change, before, after, changed_by, changed_at",
      );
    const { data, error } = await (
      clientId === null ? read.is("client_id", null) : read.eq("client_id", clientId)
    )
      .order("changed_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, from + page - 1);
    if (error) throw error;
    const rows = (data as ConfigChangeRow[] | null) ?? [];
    for (const row of rows) all.set(row.id, row);
    if (rows.length < page) return [...all.values()];
  }
}

// Every Facade phone the database gives a Client, a page at a time: the view lists each one,
// with a ring-to or not, so it passes the database's 1000 rows long before the ring-to numbers do.
export function listRingTos(): Promise<RingToRow[]> {
  return readAll<RingToRow>(
    "facade_phone_ring_tos_by_client",
    "tracking_number_id, client_id, phone_number, ring_to",
    "tracking_number_id",
  );
}

// Sets or clears where a Facade phone rings. The row names only the number: the database's
// trigger logs each change in the History of the Client the number is at then.
export async function setRingTo(input: { trackingNumberId: string; ringTo: string }) {
  const { error } = await db()
    .from("facade_phone_ring_tos")
    .upsert(
      { tracking_number_id: input.trackingNumberId, ring_to: input.ringTo.trim() || null },
      { onConflict: "tracking_number_id" },
    );
  if (error) throw error;
}

// The one row, or null before Global is read.
export async function getGlobalSettings(): Promise<GlobalRow | null> {
  const { data, error } = await db()
    .from("global_settings")
    .select("forward_to, origin, origin_date");
  if (error) throw error;
  return (data as GlobalRow[] | null)?.[0] ?? null;
}
