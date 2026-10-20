// CallSling's API, reached through the relay on our server (ADR 0001): CallSling answers only
// addresses it has approved, and Lovable Cloud has none. The relay passes requests on unchanged
// and marks its own answers (relay/index.php), so a caller can tell our server's problems from
// CallSling's. Plain Web APIs only, so the edge functions and the tests share it.

export const RELAY_URL_SECRET = "CALLSLING_RELAY_URL";
export const RELAY_SECRET_SECRET = "CALLSLING_RELAY_SECRET";

export type Relay = { url: string; secret: string };

export type CallSlingAnswer =
  // CallSling's own status and body, as it sent them.
  | { kind: "answered"; status: number; body: string }
  // The relay refused the app (e.g. Lovable's copy of the relay secret doesn't match).
  | { kind: "refused"; status: number; reason: string }
  // The relay answered, but couldn't reach CallSling.
  | { kind: "unreachable"; reason: string }
  // Our server didn't answer, or something other than the relay did.
  | { kind: "no-relay"; reason: string };

// The relay's address and secret are Lovable Cloud secrets, set by Stefan after the install.
export function readRelay(read: (name: string) => string | undefined): Relay | { missing: string } {
  const url = read(RELAY_URL_SECRET)?.trim().replace(/\/+$/, "") || null;
  const secret = read(RELAY_SECRET_SECRET)?.trim() || null;
  if (!url || !secret) {
    const unset = [url ? null : RELAY_URL_SECRET, secret ? null : RELAY_SECRET_SECRET].filter(Boolean);
    return {
      missing: `No relay set up in Lovable yet (${unset.length > 1 ? "secrets" : "secret"} ${unset.join(", ")})`,
    };
  }
  // The request carries the API key and the relay secret.
  if (!url.startsWith("https://")) {
    return { missing: `The relay's address in Lovable (${RELAY_URL_SECRET}) must start with https://` };
  }
  return { url, secret };
}

export async function callCallSling(
  endpoint: string,
  body: unknown,
  { relay, apiKey, fetch = globalThis.fetch }: { relay: Relay; apiKey: string; fetch?: typeof globalThis.fetch },
): Promise<CallSlingAnswer> {
  let response: Response;
  let text: string;
  try {
    // Header and body as the reports app's working calls used them (#1).
    response = await fetch(`${relay.url}/${endpoint}`, {
      method: "POST",
      headers: {
        "x-callsling-relay-secret": relay.secret,
        AuthorizationToken: `Token api_key=${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify(body),
      // A redirect would carry the key and the secret to wherever it points; one is reported as
      // it came instead.
      redirect: "manual",
    });
    text = await response.text();
  } catch (cause) {
    return { kind: "no-relay", reason: `Our server didn't answer: ${cause instanceof Error ? cause.message : String(cause)}` };
  }

  switch (response.headers.get("x-callsling-relay")) {
    case "forwarded":
      return { kind: "answered", status: response.status, body: text };
    case "refused":
      return { kind: "refused", status: response.status, reason: reasonIn(text) };
    case "unreachable":
      return { kind: "unreachable", reason: reasonIn(text) };
    default:
      return { kind: "no-relay", reason: `Our server answered HTTP ${response.status}, but not from the relay` };
  }
}

function reasonIn(text: string): string {
  try {
    const reason = (JSON.parse(text) as { reason?: unknown }).reason;
    if (typeof reason === "string") return reason;
  } catch {
    // not JSON
  }
  return "the relay gave no reason";
}
