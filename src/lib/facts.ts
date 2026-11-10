// A Client's Facts (#187, spec #186 stories 1–6, 8–11, 13–16, 25): what its A2P registration,
// voice agent and GHL sub-account need, each kept once on its config page. A Fact is None yet (no
// row), None with a reason, or a value. A value is Suggested (found by research, with its source
// and proof) or Confirmed (someone said yes, named). The database keeps one row per Client and
// Fact key, resets a changed value to Suggested whoever writes it, and logs every change in the
// Client's History (supabase/migrations/*_client_facts.sql).
//
// The keys are a fixed list here, not in the database, so a later Fact (the A2P website, the
// Authorized representative) is a line in FACTS. The Legal and Public business names are Facts of
// their own, never the app's internal Client name (story 25).
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { tidyName } from "@/lib/clients";

// The generated Database types don't know this table yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

export type FactKey =
  "legal_business_name" | "public_business_name" | "business_type" | "ein" | "street_address";

// Twilio's business types for a Standard registration, as its Console names them, and a Client
// with no EIN, which can only register as a Sole proprietor (#182). A Client with an EIN is never a
// Sole proprietor, whatever its legal structure, so "Sole Proprietorship" stays Twilio's.
export const BUSINESS_TYPES = [
  "Sole Proprietorship",
  "Partnership",
  "Limited Liability Corporation",
  "Co-operative",
  "Non-profit Corporation",
  "Corporation",
  "Sole proprietor (no EIN)",
] as const;

export type FactDefinition = {
  key: FactKey;
  label: string;
  // What the page says under it.
  hint: string;
  input: "text" | "choice";
  placeholder?: string;
};

export const FACTS: readonly FactDefinition[] = [
  {
    key: "legal_business_name",
    label: "Legal business name",
    hint: "As on the EIN letter. Only the A2P registration and documents use it.",
    input: "text",
  },
  {
    key: "public_business_name",
    label: "Public business name",
    hint: "What the Client site, ads, texts and the voice agent call the business.",
    input: "text",
  },
  {
    key: "business_type",
    label: "Business type",
    hint: "Without an EIN, only a Sole proprietor registration is possible.",
    input: "choice",
  },
  {
    key: "ein",
    label: "EIN",
    hint: "For a Standard A2P registration.",
    input: "text",
    placeholder: "12-3456789",
  },
  {
    key: "street_address",
    label: "Street address",
    hint: "Exactly as on the EIN letter, so Twilio's match passes.",
    input: "text",
  },
];

// A row as the browser reads it. `value` is JSON: a string for every Fact so far; structured Facts
// (an Authorized representative, the Services list) will keep an object here.
export type FactRow = {
  id: string;
  client_id: string;
  key: string;
  value: unknown;
  none_reason: string | null;
  status: "suggested" | "confirmed" | null;
  source: string | null;
  proof_url: string | null;
  confirmed_by: string | null;
  confirmed_at: string | null;
  // The signed-in user's email, null when written outside the app; set by the database.
  entered_by: string | null;
  entered_at: string;
};

type Known = FactDefinition & { row: FactRow; enteredBy: string | null; enteredAt: string };

export type Fact =
  | (FactDefinition & { state: "none yet"; row: null })
  | (Known & { state: "none"; reason: string })
  | (Known & {
      state: "suggested" | "confirmed";
      value: string;
      source: string | null;
      proofUrl: string | null;
      confirmedBy: string | null;
      confirmedAt: string | null;
    });

// Every Fact in FACTS's order, from the Client's rows. A row whose key the app doesn't know yet
// isn't shown.
export function clientFacts(rows: FactRow[], clientId: string): Fact[] {
  const mine = new Map(rows.filter((r) => r.client_id === clientId).map((r) => [r.key, r]));
  return FACTS.map((definition): Fact => {
    const row = mine.get(definition.key);
    if (!row) return { ...definition, state: "none yet", row: null };
    const known = { ...definition, row, enteredBy: row.entered_by, enteredAt: row.entered_at };
    if (row.value === null || row.value === undefined)
      return { ...known, state: "none", reason: row.none_reason ?? "" };
    return {
      ...known,
      state: row.status === "confirmed" ? "confirmed" : "suggested",
      value: typeof row.value === "string" ? row.value : JSON.stringify(row.value),
      source: row.source,
      proofUrl: row.proof_url,
      confirmedBy: row.confirmed_by,
      confirmedAt: row.confirmed_at,
    };
  });
}

export type FactValueWrite = { value: string; source: string | null; proof_url: string | null };

// A value as typed, with its source and proof link, ready to write, or why it can't be.
export function factValueInput(
  key: FactKey,
  input: { value: string; source: string; proofUrl: string },
): { write: FactValueWrite; problem?: never } | { problem: string; write?: never } {
  const definition = FACTS.find((f) => f.key === key)!;
  let value = tidyName(input.value);
  if (!value) return { problem: `Type the ${definition.label}, or mark it None.` };
  if (key === "ein") {
    const digits = value.replace(/[\s-]/g, "");
    if (!/^\d{9}$/.test(digits)) return { problem: "An EIN is 9 digits, such as 12-3456789." };
    value = `${digits.slice(0, 2)}-${digits.slice(2)}`;
  }
  if (key === "business_type" && !(BUSINESS_TYPES as readonly string[]).includes(value))
    return { problem: "Pick the business type." };
  const proof = input.proofUrl.trim();
  if (proof && !isWebAddress(proof))
    return { problem: "A proof link is a web address starting with https://." };
  return { write: { value, source: tidyName(input.source) || null, proof_url: proof || null } };
}

function isWebAddress(text: string): boolean {
  if (/\s/.test(text)) return false;
  try {
    return ["http:", "https:"].includes(new URL(text).protocol);
  } catch {
    return false;
  }
}

export function factNoneProblem(reason: string): string | null {
  return tidyName(reason) ? null : 'Say why it\'s None, such as "site run by another vendor".';
}

export function confirmationProblem(confirmedBy: string): string | null {
  return tidyName(confirmedBy) ? null : "Say who confirmed it, such as Michael or the Client.";
}

// How the History names a Fact's changes: the database logs its value under the key, and its
// status, source and proof link under the key and the part ("ein/status").
export function factHistoryLabels(): Record<string, string> {
  return Object.fromEntries(
    FACTS.flatMap(({ key, label }) => [
      [key, label],
      [`${key}/status`, `${label} status`],
      [`${key}/source`, `${label} source`],
      [`${key}/proof_url`, `${label} proof link`],
    ]),
  );
}

const COLUMNS =
  "id, client_id, key, value, none_reason, status, source, proof_url, confirmed_by, confirmed_at, entered_by, entered_at";

// A Client's Facts, a page at a time like its History: the database returns at most 1000 rows per
// request, and a short read would show a saved Fact as None yet (#204, F3). A Fact added mid-read
// can shift the pages, so a row that comes back twice is kept once.
export async function listClientFacts(clientId: string): Promise<FactRow[]> {
  const page = 1000;
  const all = new Map<string, FactRow>();
  for (let from = 0; ; from += page) {
    const { data, error } = await db()
      .from("client_facts")
      .select(COLUMNS)
      .eq("client_id", clientId)
      .order("key")
      .order("id")
      .range(from, from + page - 1);
    if (error) throw error;
    const rows = (data as FactRow[] | null) ?? [];
    for (const row of rows) all.set(row.id, row);
    if (rows.length < page) return [...all.values()];
  }
}

export const FACT_CHANGED =
  "This Fact was changed meanwhile, so nothing was saved. Look at it again and redo it.";

// A write to a Fact applies only to the row the person saw (#204, F1): the same row, its value or
// None unchanged since. The database sets entered_at on every new value or reason, whoever writes
// it, so it marks the version seen. A confirmation also needs the value still Suggested, so it
// never replaces someone else's. Nothing matched means it changed meanwhile.
type Write = {
  eq(column: string, value: string): Write;
  select(columns: string): PromiseLike<{ data: unknown[] | null; error: unknown }>;
};

async function onSeen(write: Write, seen: FactRow, also: Record<string, string> = {}) {
  let query = write.eq("id", seen.id).eq("entered_at", seen.entered_at);
  for (const [column, value] of Object.entries(also)) query = query.eq(column, value);
  const { data, error } = await query.select("id");
  if (error) throw error;
  if (!data?.length) throw new Error(FACT_CHANGED);
}

const facts = () => db().from("client_facts");

// A new Fact's row; one added meanwhile by someone else is refused by the one-per-key rule.
async function addFact(row: Record<string, unknown>): Promise<void> {
  const { error } = await facts().insert(row);
  if (error?.code === "23505") throw new Error(FACT_CHANGED);
  if (error) throw error;
}

// A value saved is Suggested: the database sets the status, who entered it and when, whatever the
// browser sends. `seen` is the Fact's row as the person saw it, if it has one.
export async function saveFactValue(input: {
  clientId: string;
  key: FactKey;
  seen: FactRow | null;
  write: FactValueWrite;
}): Promise<void> {
  const fields = { ...input.write, none_reason: null };
  if (input.seen) await onSeen(facts().update(fields), input.seen);
  else await addFact({ client_id: input.clientId, key: input.key, ...fields });
}

// None with a reason: the value, its source and proof go.
export async function saveFactNone(input: {
  clientId: string;
  key: FactKey;
  seen: FactRow | null;
  reason: string;
}): Promise<void> {
  const fields = {
    value: null,
    none_reason: tidyName(input.reason),
    source: null,
    proof_url: null,
  };
  if (input.seen) await onSeen(facts().update(fields), input.seen);
  else await addFact({ client_id: input.clientId, key: input.key, ...fields });
}

// Marks the Suggested value seen Confirmed, naming who said yes; the database dates it.
export async function confirmFact(input: { seen: FactRow; confirmedBy: string }): Promise<void> {
  await onSeen(
    facts().update({ status: "confirmed", confirmed_by: tidyName(input.confirmedBy) }),
    input.seen,
    { status: "suggested" },
  );
}

// Back to None yet.
export async function removeFact(seen: FactRow): Promise<void> {
  await onSeen(facts().delete(), seen);
}
