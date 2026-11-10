// @vitest-environment node
// The Facade email copy intake (#200), at its edge: a request in, what is kept and what is answered.
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  INLINE_MAX_BYTES,
  MAX_BYTES,
  handleFacadeEmailCopy,
  type FacadeEmailCopy,
} from "../../supabase/functions/_shared/facade-email-copy";

const SECRET = "intake-secret-0123456789abcdef";
const URL_BASE = "https://example.test/functions/v1/facade-email-copy";

// Exactly as a mail server hands it over: CRLF lines, an 8-bit byte that isn't UTF-8, no final
// newline.
const MESSAGE = new Uint8Array([
  ...new TextEncoder().encode(
    "Received: from mail.example.org\r\nFrom: Jane <jane@example.org>\r\nTo: info@flyingcowroofing.com\r\nSubject: Quote\r\n\r\nCaf",
  ),
  0xe9,
  ...new TextEncoder().encode(" roof, please"),
]);

function setup(secret: string | null = SECRET) {
  // Keyed as the database keys a copy: the raw bytes' hash and the envelope recipient.
  const rows = new Map<string, FacadeEmailCopy>();
  const files = new Map<string, Uint8Array>();
  const refusals: string[] = [];
  const deps = {
    secret: async () => secret,
    keepLarge: async (path: string, raw: Uint8Array) => {
      files.set(path, raw);
    },
    store: async (copy: FacadeEmailCopy) => {
      const key = `${copy.sha256} ${copy.envelopeRecipient.toLowerCase()}`;
      if (rows.has(key)) return "repeat" as const;
      rows.set(key, copy);
      return "stored" as const;
    },
    refused: async (reason: string) => {
      refusals.push(reason);
    },
  };
  return {
    rows: () => [...rows.values()],
    files,
    refusals,
    send: (request: Request) => handleFacadeEmailCopy(request, deps),
  };
}

function post(
  body: Uint8Array,
  {
    secret = SECRET,
    recipient = "info@flyingcowroofing.com",
  }: { secret?: string | null; recipient?: string | null } = {},
) {
  const headers: Record<string, string> = { "content-type": "message/rfc822" };
  if (secret !== null) headers["x-facade-email-secret"] = secret;
  const query = recipient === null ? "" : `?recipient=${encodeURIComponent(recipient)}`;
  return new Request(`${URL_BASE}${query}`, { method: "POST", headers, body: body as BodyInit });
}

const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

describe("Facade email copy intake", () => {
  it("keeps a copy with the right secret word for word, with its envelope recipient, and answers 200", async () => {
    const { rows, refusals, send } = setup();

    const response = await send(post(MESSAGE));

    expect(response.status).toBe(200);
    expect(response.headers.get("x-facade-email-copy")).toBe("stored");
    expect(rows()).toEqual([
      {
        sha256: sha256(MESSAGE),
        envelopeRecipient: "info@flyingcowroofing.com",
        sizeBytes: MESSAGE.byteLength,
        raw: MESSAGE,
        storagePath: null,
      },
    ]);
    expect(refusals).toEqual([]);
  });

  it("keeps the same copy delivered twice once, and answers 200 both times", async () => {
    const { rows, send } = setup();

    const first = await send(post(MESSAGE));
    const second = await send(post(MESSAGE));

    expect([first.status, second.status]).toEqual([200, 200]);
    expect(second.headers.get("x-facade-email-copy")).toBe("stored");
    expect(await second.text()).toMatch(/already/i);
    expect(rows()).toHaveLength(1);
  });

  it("keeps a catch-all copy with the exact address it was sent to", async () => {
    const { rows, send } = setup();

    await send(post(MESSAGE, { recipient: "made.up+Tag@FlyingCowRoofing.com" }));

    expect(rows()[0]?.envelopeRecipient).toBe("made.up+Tag@FlyingCowRoofing.com");
  });

  it.each([
    ["missing", null, /no x-facade-email-secret/i],
    ["wrong", "not-the-secret", /does not match/i],
  ])(
    "refuses a copy whose secret is %s, keeps nothing and records the refusal",
    async (_, secret, reason) => {
      const { rows, files, refusals, send } = setup();

      const response = await send(post(MESSAGE, { secret }));

      expect(response.status).toBe(401);
      expect(response.headers.get("x-facade-email-copy")).toBeNull();
      expect(rows()).toEqual([]);
      expect(files.size).toBe(0);
      expect(refusals).toHaveLength(1);
      expect(refusals[0]).toMatch(reason);
    },
  );

  it("refuses every copy while no secret is set in Lovable Cloud", async () => {
    const { rows, refusals, send } = setup(null);

    const response = await send(post(MESSAGE));

    expect(response.status).toBe(503);
    expect(rows()).toEqual([]);
    expect(refusals).toEqual([expect.stringMatching(/FACADE_EMAIL_COPY_SECRET/)]);
  });

  it("refuses a copy with no envelope recipient", async () => {
    const { rows, refusals, send } = setup();

    const response = await send(post(MESSAGE, { recipient: null }));

    expect(response.status).toBe(400);
    expect(rows()).toEqual([]);
    expect(refusals).toEqual([expect.stringMatching(/recipient/i)]);
  });

  it("refuses an empty copy", async () => {
    const { rows, refusals, send } = setup();

    const response = await send(post(new Uint8Array()));

    expect(response.status).toBe(400);
    expect(rows()).toEqual([]);
    expect(refusals).toHaveLength(1);
  });

  it("keeps a copy too large for a row in Cloud storage, with the row pointing at it", async () => {
    const { rows, files, send } = setup();
    const large = new Uint8Array(INLINE_MAX_BYTES + 1).fill(0x41);

    const response = await send(post(large));

    expect(response.status).toBe(200);
    const row = rows()[0] as FacadeEmailCopy;
    expect(row.raw).toBeNull();
    expect(row.storagePath).toBe(`${sha256(large)}.eml`);
    expect(row.sizeBytes).toBe(large.byteLength);
    // Compared as bytes: a deep compare of a million elements is slow.
    expect(Buffer.from(files.get(row.storagePath as string) ?? []).equals(large)).toBe(true);
  });

  it("keeps a copy of exactly the row's limit in the row", async () => {
    const { rows, files, send } = setup();

    await send(post(new Uint8Array(INLINE_MAX_BYTES).fill(0x41)));

    expect(rows()[0]?.storagePath).toBeNull();
    expect(files.size).toBe(0);
  });

  it("refuses a copy over the largest the intake takes, and keeps nothing", async () => {
    const { rows, files, refusals, send } = setup();

    const response = await send(post(new Uint8Array(MAX_BYTES + 1)));

    expect(response.status).toBe(413);
    expect(rows()).toEqual([]);
    expect(files.size).toBe(0);
    expect(refusals).toEqual([expect.stringMatching(/too large/i)]);
    // 50 MiB read in full takes a while on a busy machine.
  }, 20_000);

  it("answers 500 and doesn't say stored when the copy couldn't be kept", async () => {
    const response = await handleFacadeEmailCopy(post(MESSAGE), {
      secret: async () => SECRET,
      keepLarge: async () => {},
      store: async () => {
        throw new Error("database down");
      },
      refused: async () => {},
    });

    expect(response.status).toBe(500);
    expect(response.headers.get("x-facade-email-copy")).toBeNull();
  });

  it("answers 500 when a large copy couldn't be put in storage, and keeps no row", async () => {
    const stored: FacadeEmailCopy[] = [];
    const response = await handleFacadeEmailCopy(post(new Uint8Array(INLINE_MAX_BYTES + 1)), {
      secret: async () => SECRET,
      keepLarge: async () => {
        throw new Error("storage down");
      },
      store: async (copy) => {
        stored.push(copy);
        return "stored";
      },
      refused: async () => {},
    });

    expect(response.status).toBe(500);
    expect(stored).toEqual([]);
  });

  it("takes only POST", async () => {
    const { rows, send } = setup();

    const response = await send(new Request(URL_BASE, { method: "GET" }));

    expect(response.status).toBe(405);
    expect(rows()).toEqual([]);
  });
});
