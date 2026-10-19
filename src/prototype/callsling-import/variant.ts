// PROTOTYPE, throwaway (CallSling CSV import grilling, 2026-10-19, Q4): where imported calls show.
// Three variants on the real pages, switched with ?variant=A|B|C or the floating bar:
//   A  imported calls mixed into the Client views, marked only in a call's details
//   B  Client views keep live calls only; imported calls sit on their own temporary page
//   C  mixed in, every call marked Imported or Live, with a banner on the Client view
// The variant is kept in sessionStorage too, because the app's links drop unknown search params.
export const VARIANTS = ["A", "B", "C"] as const;
export type Variant = (typeof VARIANTS)[number];

export const VARIANT_NAMES: Record<Variant, string> = {
  A: "Mixed in, quiet",
  B: "Separate temporary page",
  C: "Mixed in, marked",
};

const KEY = "prototype:callsling-import:variant";

export function currentVariant(): Variant {
  if (typeof window === "undefined") return "A";
  const fromUrl = new URLSearchParams(window.location.search).get("variant");
  if (isVariant(fromUrl)) {
    sessionStorage.setItem(KEY, fromUrl);
    return fromUrl;
  }
  const stored = sessionStorage.getItem(KEY);
  return isVariant(stored) ? stored : "A";
}

export function switchVariant(variant: Variant) {
  sessionStorage.setItem(KEY, variant);
  const url = new URL(window.location.href);
  url.searchParams.set("variant", variant);
  // On B there is no separate page to stay on in A or C, and the other way round.
  if (variant !== "B" && url.pathname === "/imported-prototype") url.pathname = "/callsling";
  window.location.assign(url.toString());
}

// Imported calls are part of the Client views in A and C.
// prototype/client-view: always mixed in, so every Client view has a history.
export function importsMixedIn(): boolean {
  return true;
}

function isVariant(value: string | null): value is Variant {
  return value === "A" || value === "B" || value === "C";
}
