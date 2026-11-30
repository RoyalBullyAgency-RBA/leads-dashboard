export const SIGNATURE_KEY_SECRET = "CALLSLING_SIGNATURE_KEY";
export const API_KEY_SECRET = "CALLSLING_API_KEY";

export function readSecret(
  read: (name: string) => string | undefined,
  name: string,
): string | null {
  return nonEmpty(read(name)?.trim());
}

export function nonEmpty(text: string | undefined): string | null {
  return text === undefined || text === "" ? null : text;
}

// Four and four would be most of a short key.
export function keyHint(key: string | null): string | null {
  if (key === null || key === "") return null;
  const hidden = "•".repeat(8);
  return key.length >= 12 ? `${key.slice(0, 4)}${hidden}${key.slice(-4)}` : hidden;
}

// In case CallSling ever echoes the key back in a message we store and show.
export function redactKey(text: string, key: string): string {
  return text.split(key).join(keyHint(key) ?? "");
}
