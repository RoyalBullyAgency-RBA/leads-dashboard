// A Client's platform links (#191, spec #186 stories 26–29, 42): its Twilio subaccount, GHL
// location and Vapi assistant, each linked once by the platform's ID or marked None with a reason.
// What sits behind a link is read from the platform later, never typed. CallSling's company links
// are callsling_companies', as before. See supabase/migrations/*_client_platform_links.sql.

import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

// The generated Database types don't know this table yet; Lovable regenerates them on sync.
const db = () => supabase as unknown as SupabaseClient;

export type Platform = "twilio" | "ghl" | "vapi";

// A row as the database holds it: an ID, or None with a reason. No row is None yet.
export type PlatformLinkRow = {
  client_id: string;
  platform: Platform;
  external_id: string | null;
  none_reason: string | null;
};

export type PlatformLink = {
  platform: Platform;
  label: string;
  state: "none yet" | "none" | "linked";
  externalId: string | null;
  noneReason: string | null;
  // What the page shows: the ID, "None: not in GHL", or "None yet".
  shown: string;
};

// In the order the Builds use them (spec #186: Twilio subaccount first, GHL last).
// Each ID's shape is the database's check too (*_client_platform_links.sql), so a pasted Auth
// token or another platform's ID is never stored as a link.
const PLATFORMS: {
  platform: Platform;
  label: string;
  idName: string;
  tidy: (id: string) => string;
  shape: RegExp;
  shapeProblem: string;
}[] = [
  {
    platform: "twilio",
    label: "Twilio subaccount",
    idName: "Twilio subaccount SID",
    // Twilio writes a SID as AC and lowercase hex.
    tidy: (id) => (/^ac[0-9a-f]{32}$/i.test(id) ? `AC${id.slice(2).toLowerCase()}` : id),
    shape: /^AC[0-9a-f]{32}$/,
    shapeProblem: "A Twilio subaccount SID is AC followed by 32 letters and digits (0–9, a–f).",
  },
  {
    platform: "ghl",
    label: "GHL location",
    idName: "GHL location ID",
    // GHL's IDs are case-sensitive, so kept as pasted.
    tidy: (id) => id,
    shape: /^[A-Za-z0-9]+$/,
    shapeProblem: "A GHL location ID is letters and digits only.",
  },
  {
    platform: "vapi",
    label: "Vapi assistant",
    idName: "Vapi assistant ID",
    tidy: (id) => id.toLowerCase(),
    shape: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    shapeProblem: "A Vapi assistant ID looks like 1a2b3c4d-1111-4111-8111-111111111111.",
  },
];

const platformOf = (platform: Platform) => PLATFORMS.find((p) => p.platform === platform)!;

// What History calls each link's field, as the database logs it ("ghl_link").
export const PLATFORM_LINK_FIELD_LABELS: Record<string, string> = Object.fromEntries(
  PLATFORMS.map((p) => [`${p.platform}_link`, p.label]),
);

// A Client's links as its config page lists them, one per platform.
export function platformLinks(rows: PlatformLinkRow[], clientId: string): PlatformLink[] {
  return PLATFORMS.map(({ platform, label }) => {
    const row = rows.find((r) => r.client_id === clientId && r.platform === platform);
    const externalId = row?.external_id ?? null;
    const noneReason = row?.none_reason ?? null;
    const state = externalId ? "linked" : noneReason ? "none" : "none yet";
    const shown = externalId ?? (noneReason ? `None: ${noneReason}` : "None yet");
    return { platform, label, state, externalId, noneReason, shown };
  });
}

// Whether a Client's GHL Build applies, for the Build checklists (spec #186, story 42): hidden only
// when its GHL location is marked None. None yet is a gap nobody has checked, so it still shows.
export function ghlBuildApplies(links: PlatformLink[]): boolean {
  return links.find((l) => l.platform === "ghl")?.state !== "none";
}

// An ID typed for a Client's link, as it will be saved, or why it can't be: blank, not shaped like
// the platform's, or already another Client's (spec #186, story 29), named from the links already
// read. The database refuses a clash anyway, naming the Client, for one linked meanwhile.
export function checkLinkId(input: {
  platform: Platform;
  typed: string;
  clientId: string;
  rows: PlatformLinkRow[];
  clients: { id: string; name: string }[];
}): { id: string } | { problem: string } {
  const { label, idName, tidy, shape, shapeProblem } = platformOf(input.platform);
  const typed = input.typed.trim();
  if (!typed) return { problem: `Type the ${idName}.` };
  const id = tidy(typed);
  if (!shape.test(id)) return { problem: shapeProblem };
  const holder = input.rows.find(
    (r) => r.platform === input.platform && r.external_id === id && r.client_id !== input.clientId,
  );
  if (holder) {
    const name = input.clients.find((c) => c.id === holder.client_id)?.name ?? "another Client";
    return { problem: `${label} ${id} is already linked to ${name}.` };
  }
  return { id };
}

// A reason as typed, trimmed and with runs of spaces closed up; blank is none.
export function tidyReason(typed: string): string | null {
  return typed.replace(/\s+/g, " ").trim() || null;
}

// Every Client's links, a page at a time like the deliveries: the database returns at most 1000
// rows per request, and a link missing from the read would show as None yet and be added again.
// Keyed by Client and platform, a row that comes back twice is kept once.
export async function listPlatformLinks(): Promise<PlatformLinkRow[]> {
  const page = 1000;
  const all = new Map<string, PlatformLinkRow>();
  for (let from = 0; ; from += page) {
    const { data, error } = await db()
      .from("client_platform_links")
      .select("client_id, platform, external_id, none_reason")
      .order("client_id")
      .order("platform")
      .range(from, from + page - 1);
    if (error) throw error;
    const rows = (data as PlatformLinkRow[] | null) ?? [];
    for (const row of rows) all.set(`${row.client_id}/${row.platform}`, row);
    if (rows.length < page) return [...all.values()];
  }
}

// Links a platform by its ID or marks it None with a reason; `existing` says whether the Client
// has a row for it already. The database logs it in History. A change that finds no row (cleared
// elsewhere since the page read it) is refused rather than reported as saved; the page reloads the
// links, so saving again adds it.
export async function setPlatformLink(input: {
  clientId: string;
  platform: Platform;
  link: { externalId: string } | { noneReason: string };
  existing: boolean;
}): Promise<void> {
  const values =
    "externalId" in input.link
      ? { external_id: input.link.externalId, none_reason: null }
      : { external_id: null, none_reason: input.link.noneReason };
  if (!input.existing) {
    const { error } = await db()
      .from("client_platform_links")
      .insert({ client_id: input.clientId, platform: input.platform, ...values });
    if (error) throw linkWriteError(error);
    return;
  }
  const { data, error } = await db()
    .from("client_platform_links")
    .update(values)
    .eq("client_id", input.clientId)
    .eq("platform", input.platform)
    .select("platform");
  if (error) throw linkWriteError(error);
  if (!data?.length)
    throw new Error(
      `This ${platformOf(input.platform).label} link was cleared elsewhere meanwhile. Save again to add it.`,
    );
}

// Back to None yet. The database logs it in History. One already cleared elsewhere is said so, not
// reported as this clear.
export async function clearPlatformLink(input: {
  clientId: string;
  platform: Platform;
}): Promise<void> {
  const { data, error } = await db()
    .from("client_platform_links")
    .delete()
    .eq("client_id", input.clientId)
    .eq("platform", input.platform)
    .select("platform");
  if (error) throw error;
  if (!data?.length)
    throw new Error(`This ${platformOf(input.platform).label} link was already cleared elsewhere.`);
}

// The database's refusal names the Client that has the ID. Two writes at once can still meet at
// the unique index, which names none.
function linkWriteError(error: { code?: string; message: string }): Error {
  if (error.code !== "23505") return new Error(error.message);
  if (error.message.includes("is already linked to")) return new Error(error.message);
  return new Error("That ID, or this Client's link, was saved elsewhere meanwhile. Try again.");
}
