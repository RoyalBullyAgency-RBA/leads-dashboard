// Facade email copy intake (#200, spec #199). Our mail servers hand the app a copy of every email
// to a Facade email, next to its forward to the Client's Own email, through the pass-through
// script in facade-email/ (ADR 0001: the server only passes things on). The script posts the raw
// message as the body, the envelope recipient as `?recipient=`, and the servers' shared secret in
// X-Facade-Email-Secret, a Lovable Cloud secret like CallSling's signature key.
//
// A copy is kept exactly as received, and answered 200 with `X-Facade-Email-Copy: stored` only
// once it is kept, which is the one answer the script takes as delivered. A copy is known by its
// bytes' SHA-256 and its envelope recipient, so a delivery the server retries is kept once and
// still answered as stored. Plain Web APIs only, so the edge function and the tests share it.

export const SECRET_NAME = "FACADE_EMAIL_COPY_SECRET";

// Larger copies go to Cloud storage, the row pointing at them: a row's raw bytes travel as hex,
// twice their size, and the list reads the rows.
export const INLINE_MAX_BYTES = 1024 * 1024;
// Cloud storage's default largest file, and cPanel's default largest message.
export const MAX_BYTES = 50 * 1024 * 1024;

export type FacadeEmailCopy = {
  sha256: string;
  envelopeRecipient: string;
  sizeBytes: number;
  // The message itself, or null when it is in Cloud storage at `storagePath`.
  raw: Uint8Array | null;
  storagePath: string | null;
};

export type FacadeEmailCopyDeps = {
  secret: () => Promise<string | null>;
  // Puts a large copy in Cloud storage at `path`, replacing what is there (the same bytes, on a
  // retry).
  keepLarge: (path: string, raw: Uint8Array) => Promise<void>;
  // Keeps the row, tied to its Client by the database; "repeat" when it is already kept.
  store: (copy: FacadeEmailCopy) => Promise<"stored" | "repeat">;
  // Records the last refusal, for Health.
  refused: (reason: string) => Promise<void>;
};

export async function handleFacadeEmailCopy(request: Request, deps: FacadeEmailCopyDeps): Promise<Response> {
  if (request.method !== "POST") return text(405, "Only POST is accepted");

  const secret = await deps.secret();
  if (!secret) return refuse(deps, 503, `No ${SECRET_NAME} set in Lovable Cloud yet`);
  const received = request.headers.get("x-facade-email-secret")?.trim() ?? "";
  if (!received) return refuse(deps, 401, "No X-Facade-Email-Secret header");
  if (!timingSafeEqual(received, secret)) {
    return refuse(deps, 401, "Secret does not match the one set in Lovable Cloud");
  }

  const envelopeRecipient = new URL(request.url).searchParams.get("recipient")?.trim() ?? "";
  if (!/^[^@\s]+@[^@\s]+$/.test(envelopeRecipient)) {
    return refuse(deps, 400, "No envelope recipient (?recipient=) in the request");
  }

  const declared = Number(request.headers.get("content-length"));
  if (declared > MAX_BYTES) return refuse(deps, 413, tooLarge(declared));
  const raw = new Uint8Array(await request.arrayBuffer());
  if (raw.byteLength > MAX_BYTES) return refuse(deps, 413, tooLarge(raw.byteLength));
  if (raw.byteLength === 0) return refuse(deps, 400, "Empty message");

  const sha256 = await sha256Hex(raw);
  const large = raw.byteLength > INLINE_MAX_BYTES;
  const storagePath = large ? `${sha256}.eml` : null;
  let outcome: "stored" | "repeat";
  try {
    if (storagePath) await deps.keepLarge(storagePath, raw);
    outcome = await deps.store({
      sha256,
      envelopeRecipient,
      sizeBytes: raw.byteLength,
      raw: large ? null : raw,
      storagePath,
    });
  } catch (error) {
    console.error("Could not keep a Facade email copy", error);
    return text(500, "Not stored; the server should try again");
  }
  return new Response(outcome === "repeat" ? "Already stored." : "Stored.", {
    status: 200,
    headers: { "content-type": "text/plain; charset=utf-8", "x-facade-email-copy": "stored" },
  });
}

async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data as BufferSource));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function tooLarge(bytes: number): string {
  return `Message too large: ${bytes} bytes, over the ${MAX_BYTES} the intake takes`;
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function refuse(deps: FacadeEmailCopyDeps, status: number, reason: string): Promise<Response> {
  try {
    await deps.refused(reason);
  } catch (error) {
    console.error("Could not record a refused Facade email copy", error);
  }
  return text(status, reason);
}

function text(status: number, body: string): Response {
  return new Response(body, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}
