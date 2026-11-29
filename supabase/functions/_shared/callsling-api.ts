// CallSling answers only approved static IPs, so requests go through the relay on our server
// (relay/README.md). Where the webhook and the API disagree, the API wins: it matches CallSling's
// portal.

import { nonEmpty, readSecret } from "./callsling-keys.ts";

export const RELAY_URL_SECRET = "CALLSLING_RELAY_URL";
export const RELAY_SECRET_SECRET = "CALLSLING_RELAY_SECRET";

export type Relay = { url: string; secret: string };

export type CallSlingAnswer =
  | { kind: "answered"; status: number; body: string }
  | { kind: "refused"; status: number; reason: string }
  | { kind: "unreachable"; reason: string }
  | { kind: "no-relay"; reason: string };

export function relayFailureOf(answer: Exclude<CallSlingAnswer, { kind: "answered" }>): string {
  switch (answer.kind) {
    case "refused":
      return `Our server's relay refused the app (HTTP ${String(answer.status)}): ${answer.reason}`;
    case "unreachable":
      return `Our server couldn't reach CallSling: ${answer.reason}`;
    case "no-relay":
      return answer.reason;
  }
}

export function parse(body: string): unknown {
  try {
    return JSON.parse(body.charCodeAt(0) === 0xfeff ? body.slice(1) : body);
  } catch {
    return undefined;
  }
}

// A JSON object's own fields, or null for anything else.
export function objectOf(value: unknown): Record<string, unknown> | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  return Object.fromEntries(Object.entries(value));
}

export function readRelay(read: (name: string) => string | undefined): Relay | { missing: string } {
  const url = nonEmpty(read(RELAY_URL_SECRET)?.trim().replace(/\/+$/, ""));
  const secret = readSecret(read, RELAY_SECRET_SECRET);
  if (url === null || secret === null) {
    const unset = [
      url === null ? RELAY_URL_SECRET : null,
      secret === null ? RELAY_SECRET_SECRET : null,
    ].filter((name) => name !== null);
    return {
      missing: `No relay set up in Lovable yet (${unset.length > 1 ? "secrets" : "secret"} ${unset.join(", ")})`,
    };
  }
  // The request carries the API key and the relay secret.
  if (!url.startsWith("https://")) {
    return {
      missing: `The relay's address in Lovable (${RELAY_URL_SECRET}) must start with https://`,
    };
  }
  return { url, secret };
}

export function callCallSling(
  endpoint: string,
  body: unknown,
  {
    relay,
    apiKey,
    fetch = globalThis.fetch,
  }: { relay: Relay; apiKey: string; fetch?: typeof globalThis.fetch },
): Promise<CallSlingAnswer> {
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

// The relay answers a GET with 405 only after it has accepted the secret.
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

async function send(
  fetch: typeof globalThis.fetch,
  url: string,
  init: RequestInit,
): Promise<CallSlingAnswer> {
  let response: Response;
  let text: string;
  try {
    // A redirect would carry the key and the secret to wherever it points; one is reported as it
    // came instead.
    response = await fetch(url, { ...init, redirect: "manual" });
    text = await response.text();
  } catch (cause) {
    return {
      kind: "no-relay",
      reason: `Our server didn't answer: ${cause instanceof Error ? cause.message : String(cause)}`,
    };
  }

  switch (response.headers.get("x-callsling-relay")) {
    case "forwarded":
      return { kind: "answered", status: response.status, body: text };
    case "refused":
      return { kind: "refused", status: response.status, reason: reasonIn(text) };
    case "unreachable":
      return { kind: "unreachable", reason: reasonIn(text) };
    case null:
    default:
      return {
        kind: "no-relay",
        reason: `Our server answered HTTP ${String(response.status)}, but not from the relay`,
      };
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
