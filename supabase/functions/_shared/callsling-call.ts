// Which call a stored CallSling webhook delivery is, read one way for both sides: the views turn a
// delivery into a call's Message only when this reads it (src/lib/messages.ts), and the Call
// Reports import counts a call as already here from the webhook only then (callsling-import.ts).
// So the import's summary and the views agree on every call (review of #40). Plain TypeScript, so
// the edge functions and the browser share it.

export type Named = { id: string; name: string };

export type CallIdentity = { callId: string; company: Named; campaign: Named };

// The call a delivery's payload names, or why it isn't one the views can show.
export function readCallIdentity(
  payload: unknown,
): CallIdentity | { reason: "Not a call" | "No call id" | "No company or campaign" } {
  const call = isObject(payload) ? payload["call"] : null;
  if (!isObject(call)) return { reason: "Not a call" };
  const callId = idOf(call["call_id"]);
  if (!callId) return { reason: "No call id" };
  const company = named(call["company"], "company");
  const campaign = named(call["campaign"], "campaign");
  if (!company || !campaign) return { reason: "No company or campaign" };
  return { callId, company, campaign };
}

export function named(value: unknown, kind: "company" | "campaign"): Named | null {
  if (!isObject(value)) return null;
  const id = idOf(value[`${kind}_id`]);
  const name = text(value[`${kind}_name`]);
  return id && name ? { id, name } : null;
}

export function idOf(value: unknown): string | null {
  return typeof value === "number" || (typeof value === "string" && value.trim())
    ? String(value).trim()
    : null;
}

export function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
