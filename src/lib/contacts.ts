import { supabase } from "@/integrations/supabase/client";
import { readAll } from "@/lib/read-all";
import type { StoredApiRow } from "@/lib/callsling";
import type { CallSlingCompany, CallSlingNumber } from "@/lib/clients";
import { trackingNumbersOf } from "@/lib/messages";
import { oneOf, oneOrNullOf } from "@/lib/one-of";
import type { SeenNumber } from "@/lib/routing";

type ContactKind = "facade_email" | "own_email" | "facade_phone" | "own_phone";

const CONTACT_ROW_KINDS = [
  "facade_email",
  "own_email",
  "own_phone",
] as const satisfies ContactKind[];
const CONTACT_STATUSES = ["confirmed", "unconfirmed"] as const;
const CONTACT_ORIGINS = ["server read", "app"] as const;

export type ContactRow = {
  id: string;
  client_id: string;
  kind: (typeof CONTACT_ROW_KINDS)[number];
  value: string;
  forwards_to: string[];
  status: (typeof CONTACT_STATUSES)[number];
  origin: (typeof CONTACT_ORIGINS)[number];
  origin_date: string;
};

export type OwnKind = "own_email" | "own_phone";

export function isOwnKind(kind: string) {
  return kind === "own_email" || kind === "own_phone";
}

export type Contact = {
  id?: string;
  value: string;
  forwardsTo: string[];
  unconfirmed: boolean;
  callsling?: CallSlingPlace;
  ringTo?: RingTo;
};

// The database's view decides which Client a ring-to belongs to; History and Health read the same
// view.
export type RingToRow = {
  tracking_number_id: string;
  client_id: string;
  phone_number: string;
  ring_to: string | null;
};

export type RingTo = { value: string | null; check: "matches" | "differs" | "not set" };

// By ID: two campaigns or companies can share a name.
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
  ownership: "ours" | "theirs";
  editable: boolean;
  origin: string | null;
  empty: "None yet" | "No CallSling";
  contacts: Contact[];
};

export type AsOf = { date: string; label: string };

const GLOBAL_ORIGINS = ["server read"] as const;

export type GlobalRow = {
  forward_to: string[];
  origin: (typeof GLOBAL_ORIGINS)[number];
  origin_date: string;
};

export type GlobalSettings = {
  asOf: AsOf | null;
  origin: string | null;
  forwardTo: string[];
  spamCheck: "not yet";
};

export function readFrom(read: AsOf | null): string {
  return read ? `Read from our servers on ${read.label}.` : "None yet.";
}

export type ClientContactView = {
  asOf: AsOf | null;
  fields: ContactField[];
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
  companies: CallSlingCompany[];
  apiRows: StoredApiRow[];
  numbers: CallSlingNumber[];
  seenNumbers: SeenNumber[];
  ringTos: RingToRow[];
}): ClientContactView {
  const clientRows = rows.filter((r) => r.client_id === clientId);
  const linked = new Map(
    companies.filter((c) => c.client_id === clientId).map((c) => [c.company_id, c]),
  );
  const valuesOf = (kind: ContactKind): Pick<ContactField, "contacts" | "origin"> => {
    if (kind === "facade_phone") {
      const ownPhones = clientRows.filter((r) => r.kind === "own_phone").map((r) => r.value);
      // Only where the database has the number as this Client's, so the page, History and Health
      // agree.
      const ringToOf = new Map(
        ringTos.filter((r) => r.client_id === clientId).map((r) => [r.tracking_number_id, r]),
      );
      const contacts = facadePhones(linked, apiRows, numbers, seenNumbers).map((c) => {
        const row = ringToOf.get(c.callsling.trackingNumberId);
        if (!row) return c;
        return { ...c, ringTo: { value: row.ring_to, check: ringToCheck(row.ring_to, ownPhones) } };
      });
      return { contacts, origin: "CallSling" };
    }
    const kindRows = clientRows.filter((r) => r.kind === kind);
    if (isOwnKind(kind))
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
    asOf: newestDate(rows.filter((r) => r.origin === "server read")),
    fields: FIELDS.map((field) => {
      const { contacts, origin } = valuesOf(field.kind);
      return {
        ...field,
        editable: isOwnKind(field.kind),
        origin,
        empty: field.kind === "facade_phone" && linked.size === 0 ? "No CallSling" : "None yet",
        contacts: contacts.sort((a, b) => {
          const byCampaign = byName(a.callsling?.campaign, b.callsling?.campaign);
          if (byCampaign !== 0) return byCampaign;
          const byCompany = byName(a.callsling?.company, b.callsling?.company);
          if (byCompany !== 0) return byCompany;
          return a.value.localeCompare(b.value);
        }),
      };
    }),
    fromGlobal: globalSettings(global),
  };
}

function byName(a: Named | null | undefined, b: Named | null | undefined): number {
  const byNamed = (a?.name ?? "").localeCompare(b?.name ?? "");
  return byNamed !== 0 ? byNamed : (a?.id ?? "").localeCompare(b?.id ?? "");
}

type FacadePhone = Contact & { callsling: CallSlingPlace };

// A number's company is the numbers table's, else the one CallSling lists, as routing follows it.
function facadePhones(
  linked: Map<string, CallSlingCompany>,
  apiRows: StoredApiRow[],
  numbers: CallSlingNumber[],
  seenNumbers: SeenNumber[],
): FacadePhone[] {
  const companyOfNumber = new Map(numbers.map((n) => [n.tracking_number_id, n.company_id]));
  const listed = trackingNumbersOf(apiRows);
  const fromApi = listed.flatMap((n): FacadePhone[] => {
    const companyId = companyOfNumber.get(n.trackingNumberId) ?? n.companyId;
    const company = companyId === null || companyId === "" ? undefined : linked.get(companyId);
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
  const onlyDelivered = seenNumbers.flatMap((n): FacadePhone[] => {
    if (inApi.has(n.trackingNumberId)) return [];
    const companyId = companyOfNumber.get(n.trackingNumberId) ?? n.companyId;
    const company = linked.get(companyId);
    if (!company) return [];
    const campaign =
      companyId === n.companyId
        ? named(n.campaignId, n.campaignName)
        : named(company.campaign_id, company.campaign_name);
    return [
      phone(n.phoneNumber, {
        trackingNumberId: n.trackingNumberId,
        campaign,
        company: { id: company.company_id, name: company.company_name },
        listed: false,
        status: null,
      }),
    ];
  });
  return [...fromApi, ...onlyDelivered];
}

function named(id: string | null, name: string | null): Named | null {
  if (id === null || id === "" || name === null || name === "") return null;
  return { id, name };
}

function phone(value: string, callsling: CallSlingPlace): FacadePhone {
  return { value, forwardsTo: [], unconfirmed: false, callsling };
}

// ISO dates sort as text.
function newestDate(rows: ContactRow[]): AsOf | null {
  const newest = rows.reduce<string | null>(
    (best, r) => (best === null || r.origin_date > best ? r.origin_date : best),
    null,
  );
  return newest === null ? null : asOf(newest);
}

function asOf(date: string): AsOf {
  return { date, label: dayMonth(date) };
}

function serverRead(read: AsOf): string {
  return `Server read, ${read.label}`;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function dayMonth(date: string): string {
  const [, month, day] = date.split("-").map(Number);
  return `${String(day)} ${String(MONTHS[(month ?? 1) - 1])}`;
}

export function ownContactProblem(
  kind: OwnKind,
  value: string,
  others: Contact[],
  changing?: string,
): string | null {
  const typed = value.trim();
  const email = kind === "own_email";
  if (typed === "") return email ? "Type an email address." : "Type a phone number.";
  if (email && !isEmailAddress(typed)) return "That isn't an email address.";
  if (!email && digits(typed).length < 10) return "A phone number needs at least 10 digits.";
  const key = (v: string) => (email ? v.trim().toLowerCase() : digits(v));
  const taken = others.some((c) => c.id !== changing && key(c.value) === key(typed));
  return taken ? `${email ? "Own email" : "Own phone"} already has ${typed}.` : null;
}

export function digits(value: string): string {
  return value.replace(/\D/g, "");
}

// The database's public.phone_digits compares the same way.
function nationalDigits(value: string): string {
  return digits(value).replace(/^1(\d{10})$/, "$1");
}

export function ringToCheck(ringTo: string | null, ownPhones: string[]): RingTo["check"] {
  if (ringTo === null) return "not set";
  const ringing = nationalDigits(ringTo);
  return ownPhones.some((p) => nationalDigits(p) === ringing) ? "matches" : "differs";
}

export function ringToProblem(value: string): string | null {
  const typed = value.trim();
  return typed !== "" && digits(typed).length < 10
    ? "A phone number needs at least 10 digits."
    : null;
}

export const DOMAIN_ROLE_VALUES = ["client_site", "facade_domain", "both"] as const;
export type DomainRole = (typeof DOMAIN_ROLE_VALUES)[number];
export const DOMAIN_PARTY_VALUES = ["royal_bully", "client", "other"] as const;
export type DomainParty = (typeof DOMAIN_PARTY_VALUES)[number];

export type DomainRow = {
  id: string;
  client_id: string;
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
  role: string;
  catchAll: "on" | null;
  owner: string;
  dnsControl: string;
  mailHost: string;
};

export const DOMAIN_ROLES: Record<DomainRole, string> = {
  client_site: "Client site",
  facade_domain: "Facade domain",
  both: "Client site and Facade domain",
};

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

// As the database refuses them.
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

export type DomainInput = Omit<DomainRow, "id" | "client_id">;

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

export function domainProblem(
  input: DomainInput,
  rows: DomainRow[],
  clients: { id: string; name: string }[],
  changing?: string,
): string | null {
  const name = domainName(input.name);
  if (name === "") return "Type a domain name.";
  if (!DOMAIN.test(name)) return "That isn't a domain name, such as flyingcow.com.";
  const taken = rows.find((r) => r.id !== changing && r.name === name);
  if (taken) {
    const holder = clients.find((c) => c.id === taken.client_id)?.name ?? "another Client";
    return `${name} is already ${holder}'s domain.`;
  }
  const unnamed = DOMAIN_PARTIES.find(
    ({ party, company }) => input[party] === "other" && (input[company]?.trim() ?? "") === "",
  );
  if (unnamed) return `Name the company that ${unnamed.what}.`;
  // History names another company, so it mustn't read as a fixed choice.
  const fixed = DOMAIN_PARTIES.map(({ party, company }) =>
    input[party] === "other" ? (input[company] ?? "").trim() : "",
  ).find((company) => isFixedChoice(company));
  return fixed !== undefined
    ? `${fixed} is one of the choices: pick it instead of Another company.`
    : null;
}

// As the database checks it.
export function isEmailAddress(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

const CONFIG_CHANGE_VALUES = ["added", "changed", "removed", "server read"] as const;

export type ConfigChangeRow = {
  id: number;
  client_id: string | null;
  table_name: string;
  row_id: string | null;
  field: string | null;
  change: (typeof CONFIG_CHANGE_VALUES)[number];
  before: string | null;
  after: string | null;
  changed_by: string | null;
  changed_at: string;
};

export type HistoryEntry = {
  id: number;
  at: string;
  who: string | null;
  what: string;
};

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
  jobs_crm: "Jobs CRM",
  jobs_intake: "How Jobs come in",
  jobs_access: "Our access to the Jobs CRM",
};
const TABLE_FIELD_LABELS: Record<string, string> = {
  "recipients.recipient": "Recipient",
  "recipients.name": "Recipient name",
  "recipients.how": "Recipient reached by",
  "recipients.address": "Recipient address",
  "recipients.channels": "Recipient Channels",
  "recipients.switched_on": "Recipient on or off",
  "global_recipients_off.from_global": "From Global",
};

export function configHistory(rows: ConfigChangeRow[], clientId: string | null): HistoryEntry[] {
  return rows
    .filter((r) => r.client_id === clientId)
    .sort((a, b) => {
      const byTime = b.changed_at.localeCompare(a.changed_at);
      return byTime !== 0 ? byTime : b.id - a.id;
    })
    .map((r) => ({ id: r.id, at: r.changed_at, who: r.changed_by, what: changeText(r) }));
}

function changeText({ table_name, field, change, before, after }: ConfigChangeRow): string {
  if (change === "server read") return `Read from our servers, ${dayMonth(after ?? "")}`;
  if (table_name === "clients" && field === "name" && change === "added")
    return `Added as a Client named ${String(after)}`;
  // The database logs a key as set or removed, never the key.
  if (field === "jobs_crm_key") return `Jobs CRM key ${change === "removed" ? "removed" : "set"}`;
  if (table_name === "clients" && field === "active")
    return after === "inactive" ? "Marked inactive" : "Marked active";
  const label =
    TABLE_FIELD_LABELS[`${table_name}.${String(field)}`] ??
    FIELD_LABELS[field ?? ""] ??
    field ??
    "Config";
  if (change === "added") return `${label} added: ${String(after)}`;
  if (change === "removed") return `${label} removed: ${String(before)}`;
  if (before === null) return `${label} set to ${String(after)}`;
  if (after === null) return `${label} cleared, was ${before}`;
  return `${label} changed from ${before} to ${after}`;
}

export async function listClientContacts(): Promise<ContactRow[]> {
  const rows = await readAll(
    () =>
      supabase
        .from("client_contacts")
        .select("id, client_id, kind, value, forwards_to, status, origin, origin_date"),
    "id",
  );
  return rows.map((row) => ({
    ...row,
    kind: oneOf(CONTACT_ROW_KINDS, row.kind),
    status: oneOf(CONTACT_STATUSES, row.status),
    origin: oneOf(CONTACT_ORIGINS, row.origin),
  }));
}

export async function addOwnContact(input: { clientId: string; kind: OwnKind; value: string }) {
  const { error } = await supabase
    .from("client_contacts")
    .insert({ client_id: input.clientId, kind: input.kind, value: input.value.trim() });
  if (error) throw error;
}

export async function changeOwnContact(input: { id: string; value: string }) {
  const { error } = await supabase
    .from("client_contacts")
    .update({ value: input.value.trim() })
    .eq("id", input.id);
  if (error) throw error;
}

export async function removeOwnContact(id: string) {
  const { error } = await supabase.from("client_contacts").delete().eq("id", id);
  if (error) throw error;
}

export async function listClientDomains(): Promise<DomainRow[]> {
  const page = 1000;
  const all: DomainRow[] = [];
  for (let after: string | null = null; ;) {
    let query = supabase
      .from("client_domains")
      .select(
        "id, client_id, name, role, owner, owner_company, dns_control, dns_company, mail_host, mail_company",
      )
      .order("id", { ascending: true })
      .limit(page);
    if (after !== null) query = query.gt("id", after);
    const { data, error } = await query;
    if (error) throw error;
    const rows = data;
    for (const row of rows) {
      all.push({
        ...row,
        role: oneOf(DOMAIN_ROLE_VALUES, row.role),
        owner: oneOrNullOf(DOMAIN_PARTY_VALUES, row.owner),
        dns_control: oneOrNullOf(DOMAIN_PARTY_VALUES, row.dns_control),
        mail_host: oneOrNullOf(DOMAIN_PARTY_VALUES, row.mail_host),
      });
    }
    const last = rows.at(-1);
    if (rows.length < page || last === undefined) return all;
    after = last.id;
  }
}

function domainColumns(input: DomainInput): DomainInput {
  const columns: DomainInput = { ...EMPTY_DOMAIN, name: domainName(input.name), role: input.role };
  for (const { party, company } of DOMAIN_PARTIES) {
    columns[party] = input[party];
    columns[company] = input[party] === "other" ? (input[company]?.trim() ?? null) : null;
  }
  return columns;
}

export async function addDomain(input: { clientId: string; domain: DomainInput }) {
  const { error } = await supabase
    .from("client_domains")
    .insert({ client_id: input.clientId, ...domainColumns(input.domain) });
  if (error) throw error;
}

export async function changeDomain(input: { id: string; domain: DomainInput }) {
  const { error } = await supabase
    .from("client_domains")
    .update(domainColumns(input.domain))
    .eq("id", input.id);
  if (error) throw error;
}

export async function removeDomain(id: string) {
  const { error } = await supabase.from("client_domains").delete().eq("id", id);
  if (error) throw error;
}

// An entry logged mid-read shifts the pages, so a row can come back twice.
export async function listConfigChanges(clientId: string | null): Promise<ConfigChangeRow[]> {
  const page = 1000;
  const all = new Map<number, ConfigChangeRow>();
  for (let from = 0; ; from += page) {
    const read = supabase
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
    for (const row of data) {
      all.set(row.id, { ...row, change: oneOf(CONFIG_CHANGE_VALUES, row.change) });
    }
    if (data.length < page) return [...all.values()];
  }
}

// The view joins on the numbers and keeps only those linked to a Client, so none of its columns
// but the ring-to is null, though the generated types say any may be.
export async function listRingTos(): Promise<RingToRow[]> {
  const rows = await readAll(
    () =>
      supabase
        .from("facade_phone_ring_tos_by_client")
        .select("tracking_number_id, client_id, phone_number, ring_to"),
    "tracking_number_id",
  );
  return rows.map(({ tracking_number_id, client_id, phone_number, ring_to }) => {
    if (tracking_number_id === null || client_id === null || phone_number === null) {
      throw new Error(
        `A ring-to row is missing its number or Client: ${String(tracking_number_id)}`,
      );
    }
    return { tracking_number_id, client_id, phone_number, ring_to };
  });
}

export async function setRingTo(input: { trackingNumberId: string; ringTo: string }) {
  const ringTo = input.ringTo.trim();
  const { error } = await supabase
    .from("facade_phone_ring_tos")
    .upsert(
      { tracking_number_id: input.trackingNumberId, ring_to: ringTo === "" ? null : ringTo },
      { onConflict: "tracking_number_id" },
    );
  if (error) throw error;
}

export async function getGlobalSettings(): Promise<GlobalRow | null> {
  const { data, error } = await supabase
    .from("global_settings")
    .select("forward_to, origin, origin_date");
  if (error) throw error;
  const row = data[0];
  return row === undefined ? null : { ...row, origin: oneOf(GLOBAL_ORIGINS, row.origin) };
}
