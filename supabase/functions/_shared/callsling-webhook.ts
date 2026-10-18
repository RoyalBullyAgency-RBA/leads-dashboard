// CallSling webhook intake. CallSling signs each delivery with HMAC-SHA256 over the raw body,
// hex in the X-Signature header, keyed with the signature key from Account → API Integration
// (https://callsling.com/webhook-document), set as a Lovable Cloud secret. A signed delivery is
// kept exactly as received; any other request stores nothing. Plain Web APIs only, so the edge
// function and the tests share it.

export type Delivery = {
  contentType: string | null;
  headers: Record<string, string>;
  body: string;
  bodyBase64: string | null;
  payload: unknown;
};

export type WebhookDeps = {
  signatureKey: () => Promise<string | null>;
  store: (delivery: Delivery) => Promise<void>;
  refused: (reason: string) => Promise<void>;
};

const MAX_BODY_BYTES = 1_000_000;

export async function handleCallSlingWebhook(request: Request, deps: WebhookDeps): Promise<Response> {
  // Answered without storing, in case CallSling checks the address when it is saved.
  if (request.method === "GET" || request.method === "HEAD") return text(200, "CallSling webhook receiver");
  if (request.method !== "POST") return text(405, "Only POST is accepted");

  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.byteLength > MAX_BODY_BYTES) return refuse(deps, 413, "Body too large");

  const key = await deps.signatureKey();
  if (!key) return refuse(deps, 503, "No signature key set in Lovable yet");

  const received = request.headers.get("x-signature")?.trim().toLowerCase() ?? "";
  if (!received) return refuse(deps, 401, "No X-Signature header");
  if (!timingSafeEqual(received, await hmacHex(key, raw))) {
    return refuse(deps, 401, "Signature does not match the key set in Lovable");
  }

  const { body, bodyBase64 } = decodeBody(raw);
  const contentType = request.headers.get("content-type");
  await deps.store({
    contentType,
    headers: Object.fromEntries(request.headers),
    body,
    bodyBase64,
    payload: parsePayload(body, contentType),
  });
  return text(200, "Webhook received successfully.");
}

export async function hmacHex(key: string, data: BufferSource): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, data));
  return Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// The text as sent, byte for byte (a BOM included). A body that isn't valid UTF-8 is also kept
// as base64, since the text then can't hold it exactly.
function decodeBody(raw: Uint8Array): { body: string; bodyBase64: string | null } {
  try {
    return { body: new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(raw), bodyBase64: null };
  } catch {
    let binary = "";
    for (const byte of raw) binary += String.fromCharCode(byte);
    return { body: new TextDecoder().decode(raw), bodyBase64: btoa(binary) };
  }
}

// JSON as an object; a form post as its fields; anything else only as the raw body.
function parsePayload(body: string, contentType: string | null): unknown {
  if (contentType?.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(body));
  }
  try {
    return JSON.parse(body.charCodeAt(0) === 0xfeff ? body.slice(1) : body);
  } catch {
    return null;
  }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function refuse(deps: WebhookDeps, status: number, reason: string): Promise<Response> {
  await deps.refused(reason);
  return text(status, reason);
}

function text(status: number, body: string): Response {
  return new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}
