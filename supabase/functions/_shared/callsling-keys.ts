// The two CallSling keys are Lovable Cloud secrets (Stefan, 2026-10-18: app-wide, so they live in
// Lovable, not in the app). The functions read them from the environment; the browser never sees
// them. Plain Web APIs only, so the edge functions and the tests share it.

export const SIGNATURE_KEY_SECRET = "CALLSLING_SIGNATURE_KEY";
export const API_KEY_SECRET = "CALLSLING_API_KEY";

export function readSecret(read: (name: string) => string | undefined, name: string): string | null {
  return read(name)?.trim() || null;
}

// The usual masked shape (Stefan, 2026-10-18: "shows like the shape and censors some of it"):
// first and last four characters of a long key; nothing of a short one, where four and four
// would be most of it. Two keys can share a hint.
export function keyHint(key: string | null): string | null {
  if (!key) return null;
  const hidden = "•".repeat(8);
  return key.length >= 12 ? `${key.slice(0, 4)}${hidden}${key.slice(-4)}` : hidden;
}

// In case CallSling ever echoes the key back in a message we store and show.
export function redactKey(text: string, key: string): string {
  return text.split(key).join(keyHint(key) ?? "");
}
