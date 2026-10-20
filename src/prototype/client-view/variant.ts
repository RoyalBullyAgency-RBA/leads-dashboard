// PROTOTYPE, throwaway (#39, 2026-10-19): what a Client's view opens on. Three variants of the real
// Client view, on the real route, switched with ?variant=B|C|D|E or the floating bar:
//   B  Overview: opens on the numbers (this month, by week, by Source), recent Messages below
//   C  Leads: opens on the people, one row per caller, each with their Messages as a timeline
//   D  C's Leads under B's headline band
//   E  Is the funnel leaky? B's analytics as a funnel, D's timeline on the right (2026-10-20)
// A (Inbox) was dropped on #39 (Stefan, 2026-10-20): the view is read-only, nobody works leads in
// it. Its file stays for reference.
// Made-up imported calls (from prototype/callsling-import) are always mixed in, so each Client has
// a real-looking history; each variant marks them its own way. Nothing is stored.
// The variant is kept in sessionStorage too, because the app's links drop unknown search params.
export const VARIANTS = ["B", "C", "D", "E"] as const;
export type Variant = (typeof VARIANTS)[number];

export const VARIANT_NAMES: Record<Variant, string> = {
  B: "Overview: opens on numbers",
  C: "Leads: opens on people",
  D: "Leads under the numbers",
  E: "Is the funnel leaky?",
};

const KEY = "prototype:client-view:variant";

export function currentVariant(): Variant {
  if (typeof window === "undefined") return "E";
  const fromUrl = new URLSearchParams(window.location.search).get("variant");
  if (isVariant(fromUrl)) {
    sessionStorage.setItem(KEY, fromUrl);
    return fromUrl;
  }
  const stored = sessionStorage.getItem(KEY);
  return isVariant(stored) ? stored : "E";
}

export function switchVariant(variant: Variant) {
  sessionStorage.setItem(KEY, variant);
  const url = new URL(window.location.href);
  url.searchParams.set("variant", variant);
  window.location.assign(url.toString());
}

function isVariant(value: string | null): value is Variant {
  return value === "B" || value === "C" || value === "D" || value === "E";
}
