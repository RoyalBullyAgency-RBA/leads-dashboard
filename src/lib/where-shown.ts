// Where a Facade phone or a Facade email is shown (#112, #114, spec #102 stories 24-28, 33-34): a Client site (with its domain),
// the Google Business Profile, an ad, social media, or somewhere else named, each with a free note.
// Its entries are its Source (Stefan, 2026-10-24): one credits its Messages to that place; several
// credit them to all of them together, as one Source, since a call can't say which place it came
// from; none leaves the number standing for itself. The Source labels typed on the CallSling page
// before became entries of somewhere else, named as the label was. See *_where_shown.sql.
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// The generated Database types don't know this table yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;
export type WhereShownKind =
  "client_site" | "google_business_profile" | "ad" | "social_media" | "other";

// One of tracking_number_id (a Facade phone) and contact_id (a Facade email) is set.
export type WhereShownRow = {
  id: string;
  tracking_number_id: string | null;
  contact_id: string | null;
  kind: WhereShownKind;
  // The Client site's domain, for a Client site; null if it isn't set.
  domain_id: string | null;
  // Free; for somewhere else, its name.
  note: string | null;
};

// In this order in a Source naming several.
export const WHERE_SHOWN_KINDS: Record<WhereShownKind, string> = {
  client_site: "Client site",
  google_business_profile: "Google Business Profile",
  ad: "Ad",
  social_media: "Social media",
  other: "Somewhere else",
};

const ORDER = Object.keys(WHERE_SHOWN_KINDS);

// Entries in the order a Source names them: by kind, then note.
export function byPlace(a: WhereShownRow, b: WhereShownRow): number {
  return (
    ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || (a.note ?? "").localeCompare(b.note ?? "")
  );
}

// The Source of a number shown in these places: the place, or every place as one ("Client site or
// Google Business Profile"); null for none. A place is its kind, somewhere else its note. Two
// entries of one kind, two Client sites say, are one place.
export function sourceName(entries: WhereShownRow[]): string | null {
  const places = [
    ...new Set(
      [...entries]
        .sort(byPlace)
        .map((e) =>
          e.kind === "other"
            ? e.note?.trim() || WHERE_SHOWN_KINDS.other
            : WHERE_SHOWN_KINDS[e.kind],
        ),
    ),
  ];
  if (places.length === 0) return null;
  if (places.length === 1) return places[0]!;
  return `${places.slice(0, -1).join(", ")} or ${places.at(-1)}`;
}

// Each number's Source by its tracking number ID, for the numbers shown somewhere.
export function numberSources(rows: WhereShownRow[]): Map<string, string> {
  const byNumber = new Map<string, WhereShownRow[]>();
  for (const row of rows) {
    const id = row.tracking_number_id;
    if (id) byNumber.set(id, [...(byNumber.get(id) ?? []), row]);
  }
  return new Map([...byNumber].map(([id, entries]) => [id, sourceName(entries)!]));
}

export async function listWhereShown(): Promise<WhereShownRow[]> {
  const { data, error } = await db()
    .from("where_shown")
    .select("id, tracking_number_id, contact_id, kind, domain_id, note");
  if (error) throw error;
  return (data as WhereShownRow[] | null) ?? [];
}

// A place to add: its kind, a Client site's domain, and a note.
export type WhereShownInput = Omit<WhereShownRow, "id">;

// Why a place can't be saved as typed, or null if it can. Shown in two places, or on another
// Client's site, is flagged and still saved (#102, story 28).
export function whereShownProblem(input: WhereShownInput): string | null {
  if (input.kind === "other" && !input.note?.trim()) return "Name where it is shown.";
  return null;
}

// The database's trigger logs it in the number's Client's History.
export async function addWhereShown(input: WhereShownInput) {
  const { error } = await db()
    .from("where_shown")
    .insert({
      tracking_number_id: input.tracking_number_id,
      contact_id: input.contact_id,
      kind: input.kind,
      domain_id: input.kind === "client_site" ? input.domain_id : null,
      note: input.note?.trim() || null,
    });
  if (error) throw error;
}

export async function removeWhereShown(id: string) {
  const { error } = await db().from("where_shown").delete().eq("id", id);
  if (error) throw error;
}
