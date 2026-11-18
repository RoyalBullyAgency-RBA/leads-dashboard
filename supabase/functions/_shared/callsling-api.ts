// CallSling's API, reached through the relay on our WHM server, `server.royalbully.net`
// (173.214.169.34). CallSling answers only static IPs it has approved per account, and Lovable
// Cloud has no fixed address; if the server's address changes, CallSling must approve the new one.
// The relay checks its own secret, passes requests on to `callsling.com/api/*` unchanged and marks
// its own answers (relay/index.php), so a caller can tell our server's problems from CallSling's.
// It keeps no data and makes no decisions: polling, merging and storage stay in the app, where
// they're tested and versioned, which is why a poller on the server was rejected. Where the webhook
// and the API disagree about a call, the API wins: it matches CallSling's portal, while the webhook
// has sent `completed` for a call the portal records as missed, and has never sent texts or busy
// calls. Plain Web APIs only, so the edge functions and the tests share it.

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

// An answer that never came from CallSling, in words that start at our server, so it isn't put
// down to CallSling. The sync's run message and Health's failed row both say this (#159).
export function relayFailureOf(answer: Exclude<CallSlingAnswer, { kind: "answered" }>): string {
  switch (answer.kind) {
    case "refused":
      return `Our server's relay refused the app (HTTP ${answer.status}): ${answer.reason}`;
    case "unreachable":
      return `Our server couldn't reach CallSling: ${answer.reason}`;
    case "no-relay":
      return answer.reason;
  }
}

// CallSling's answer as JSON, a byte-order mark allowed; undefined if it isn't, which no JSON
// parses to. The one reading of a body, so the sync parses a page once and hands it on (#159).
export function parse(body: string): unknown {
  try {
    return JSON.parse(body.charCodeAt(0) === 0xfeff ? body.slice(1) : body);
  } catch {
    return undefined;
  }
}

// The relay's address and secret are Lovable Cloud secrets, set by hand after the install
// (relay/README.md).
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

export function callCallSling(
  endpoint: string,
  body: unknown,
  { relay, apiKey, fetch = globalThis.fetch }: { relay: Relay; apiKey: string; fetch?: typeof globalThis.fetch },
): Promise<CallSlingAnswer> {
  // Header and body as the reports app's working calls used them (#1).
  return send(fetch, `${relay.url}/${endpoint}`, {
    method: "POST",
    headers: {
      "x-callsling-relay-secret": relay.secret,
      AuthorizationToken: `Token api_key=${apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

// A GET carrying the relay secret and no API key, which Health's "Check now" sends while it leaves
// CallSling alone (#100): the relay refuses it with 405 only once it has accepted the secret, so the
// answer proves our server and the secret without reaching CallSling.
export function probeRelay({
  relay,
  fetch = globalThis.fetch,
}: {
  relay: Relay;
  fetch?: typeof globalThis.fetch;
}): Promise<CallSlingAnswer> {
  return send(fetch, `${relay.url}/all-calls`, {
    method: "GET",
    headers: { "x-callsling-relay-secret": relay.secret },
  });
}

async function send(fetch: typeof globalThis.fetch, url: string, init: RequestInit): Promise<CallSlingAnswer> {
  let response: Response;
  let text: string;
  try {
    // A redirect would carry the key and the secret to wherever it points; one is reported as it
    // came instead.
    response = await fetch(url, { ...init, redirect: "manual" });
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
