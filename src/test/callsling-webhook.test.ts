// @vitest-environment node
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  type Delivery,
  handleCallSlingWebhook,
} from "../../supabase/functions/_shared/callsling-webhook";

const KEY = "test-signature-key";

function setup(key: string | null = KEY) {
  const stored: Delivery[] = [];
  const refusals: string[] = [];
  const deps = {
    signatureKey: async () => key,
    store: async (delivery: Delivery) => {
      stored.push(delivery);
    },
    refused: async (reason: string) => {
      refusals.push(reason);
    },
  };
  return { stored, refusals, send: (request: Request) => handleCallSlingWebhook(request, deps) };
}

// Signed the way CallSling's guide shows: HMAC-SHA256 of the raw body, hex.
function post(
  body: string,
  {
    signature,
    contentType = "application/json",
  }: { signature?: string; contentType?: string } = {},
) {
  const headers: Record<string, string> = { "content-type": contentType };
  headers["x-signature"] = signature ?? createHmac("sha256", KEY).update(body).digest("hex");
  return new Request("https://example.test/functions/v1/callsling-webhook", {
    method: "POST",
    headers,
    body,
  });
}

describe("CallSling webhook", () => {
  it("keeps a correctly signed delivery exactly as received and answers 200", async () => {
    const { stored, refusals, send } = setup();
    const body = '{"call_id": 42,  "caller_phone_number":"+15551234567"}';

    const response = await send(post(body));

    expect(response.status).toBe(200);
    expect(stored).toHaveLength(1);
    expect(stored[0]?.body).toBe(body);
    expect(stored[0]?.payload).toEqual({ call_id: 42, caller_phone_number: "+15551234567" });
    expect(stored[0]?.headers["content-type"]).toBe("application/json");
    expect(refusals).toEqual([]);
  });

  it("accepts the signature in upper-case hex", async () => {
    const { stored, send } = setup();
    const body = '{"a":1}';

    const response = await send(
      post(body, { signature: createHmac("sha256", KEY).update(body).digest("hex").toUpperCase() }),
    );

    expect(response.status).toBe(200);
    expect(stored).toHaveLength(1);
  });

  it("keeps a signed form post with its fields as the payload", async () => {
    const { stored, send } = setup();

    await send(
      post("call_id=42&status=completed", { contentType: "application/x-www-form-urlencoded" }),
    );

    expect(stored[0]?.payload).toEqual({ call_id: "42", status: "completed" });
  });

  it("keeps a signed body that isn't JSON, with no parsed payload", async () => {
    const { stored, send } = setup();

    await send(post("not json", { contentType: "text/plain" }));

    expect(stored[0]?.body).toBe("not json");
    expect(stored[0]?.payload).toBeNull();
  });

  it("keeps a byte-order mark and any non-UTF-8 bytes exactly", async () => {
    const { stored, send } = setup();
    const withBom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode('{"a":1}')]);
    const notUtf8 = new Uint8Array([0x61, 0xff, 0x62]);

    for (const bytes of [withBom, notUtf8]) {
      const signature = createHmac("sha256", KEY).update(bytes).digest("hex");
      await send(
        new Request("https://example.test/", {
          method: "POST",
          headers: { "x-signature": signature },
          body: bytes,
        }),
      );
    }

    expect(stored[0]?.body).toBe(String.fromCharCode(0xfeff) + '{"a":1}');
    expect(stored[0]?.bodyBase64).toBeNull();
    expect(stored[0]?.payload).toEqual({ a: 1 });
    expect(Buffer.from(stored[1]?.bodyBase64 ?? "", "base64")).toEqual(Buffer.from(notUtf8));
  });

  it("refuses an unsigned delivery with 401 and stores nothing", async () => {
    const { stored, refusals, send } = setup();
    const request = new Request("https://example.test/", { method: "POST", body: '{"a":1}' });

    const response = await send(request);

    expect(response.status).toBe(401);
    expect(stored).toEqual([]);
    expect(refusals).toEqual(["No X-Signature header"]);
  });

  it("refuses a delivery signed with another key with 401 and stores nothing", async () => {
    const { stored, send } = setup();
    const body = '{"a":1}';

    const response = await send(
      post(body, { signature: createHmac("sha256", "other-key").update(body).digest("hex") }),
    );

    expect(response.status).toBe(401);
    expect(stored).toEqual([]);
  });

  it("refuses a body changed after signing", async () => {
    const { stored, send } = setup();
    const signed = post('{"a":1}');
    const tampered = new Request(signed.url, {
      method: "POST",
      headers: signed.headers,
      body: '{"a":2}',
    });

    const response = await send(tampered);

    expect(response.status).toBe(401);
    expect(stored).toEqual([]);
  });

  it("refuses everything while no signature key is saved", async () => {
    const { stored, refusals, send } = setup(null);

    const response = await send(post('{"a":1}'));

    expect(response.status).toBe(503);
    expect(stored).toEqual([]);
    expect(refusals).toEqual(["No signature key saved in the dashboard yet"]);
  });

  it("answers a GET without storing anything", async () => {
    const { stored, refusals, send } = setup();

    const response = await send(new Request("https://example.test/"));

    expect(response.status).toBe(200);
    expect(stored).toEqual([]);
    expect(refusals).toEqual([]);
  });
});
