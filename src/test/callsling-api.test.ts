// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  callCallSling,
  probeRelay,
  readRelay,
} from "../../supabase/functions/_shared/callsling-api";

const relay = { url: "https://relay.example.net", secret: "relay-secret-0123456789abcdef" };
const apiKey = "CS-ABCDEFGHIJKLMNOP12";

type Sent = { url: string; init: RequestInit };

// A fake relay: records what the app sent, answers as told.
function fakeRelay(answer: () => Response | Promise<Response>) {
  const sent: Sent[] = [];
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), init: init ?? {} });
    return answer();
  };
  return { sent, fetch: fetch as typeof globalThis.fetch };
}

function marked(marker: string, status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "x-callsling-relay": marker, "content-type": "application/json" },
  });
}

describe("calling CallSling through the relay", () => {
  it("posts the body to the endpoint on the relay, with the relay secret and the API key", async () => {
    const { sent, fetch } = fakeRelay(() => marked("forwarded", 200, { status: "success" }));
    await callCallSling("all-calls", { page: 1, per_page: 1 }, { relay, apiKey, fetch });

    expect(sent).toHaveLength(1);
    const headers = new Headers(sent[0]?.init.headers);
    expect(sent[0]?.url).toBe("https://relay.example.net/all-calls");
    expect(sent[0]?.init.method).toBe("POST");
    expect(sent[0]?.init.body).toBe('{"page":1,"per_page":1}');
    expect(headers.get("x-callsling-relay-secret")).toBe(relay.secret);
    expect(headers.get("authorizationtoken")).toBe(`Token api_key=${apiKey}`);
    expect(headers.get("content-type")).toBe("application/json");
    // A redirect would carry the key and the secret to wherever it points.
    expect(sent[0]?.init.redirect).toBe("manual");
  });

  it("gives CallSling's own status and body", async () => {
    const said = { status: "error", message: "Your server IP is not authorized" };
    const { fetch } = fakeRelay(() => marked("forwarded", 403, said));

    expect(await callCallSling("all-calls", {}, { relay, apiKey, fetch })).toEqual({
      kind: "answered",
      status: 403,
      body: JSON.stringify(said),
    });
  });

  it("tells our server's refusal apart from CallSling's", async () => {
    const { fetch } = fakeRelay(() =>
      marked("refused", 401, { relay: "refused", reason: "Missing or wrong relay secret" }),
    );

    expect(await callCallSling("all-calls", {}, { relay, apiKey, fetch })).toEqual({
      kind: "refused",
      status: 401,
      reason: "Missing or wrong relay secret",
    });
  });

  it("says when our server couldn't reach CallSling", async () => {
    const { fetch } = fakeRelay(() =>
      marked("unreachable", 502, {
        relay: "unreachable",
        reason: "CallSling did not answer: timed out",
      }),
    );

    expect(await callCallSling("all-calls", {}, { relay, apiKey, fetch })).toEqual({
      kind: "unreachable",
      reason: "CallSling did not answer: timed out",
    });
  });

  it("says when something other than the relay answered on our server", async () => {
    const { fetch } = fakeRelay(() => new Response("<h1>Not Found</h1>", { status: 404 }));

    expect(await callCallSling("all-calls", {}, { relay, apiKey, fetch })).toEqual({
      kind: "no-relay",
      reason: "Our server answered HTTP 404, but not from the relay",
    });
  });

  it("says when our server's answer broke off", async () => {
    const broken = new ReadableStream({
      pull(controller) {
        controller.error(new TypeError("connection reset"));
      },
    });
    const { fetch } = fakeRelay(
      () => new Response(broken, { status: 200, headers: { "x-callsling-relay": "forwarded" } }),
    );

    expect(await callCallSling("all-calls", {}, { relay, apiKey, fetch })).toEqual({
      kind: "no-relay",
      reason: "Our server didn't answer: connection reset",
    });
  });

  it("says when our server didn't answer at all", async () => {
    const { fetch } = fakeRelay(() => Promise.reject(new TypeError("connection refused")));

    expect(await callCallSling("all-calls", {}, { relay, apiKey, fetch })).toEqual({
      kind: "no-relay",
      reason: "Our server didn't answer: connection refused",
    });
  });
});

describe("reading the relay's settings", () => {
  const env = (values: Record<string, string>) => (name: string) => values[name];

  it("reads its address and secret from Lovable's secrets", () => {
    expect(
      readRelay(
        env({
          CALLSLING_RELAY_URL: " https://relay.example.net/ ",
          CALLSLING_RELAY_SECRET: " s3cret ",
        }),
      ),
    ).toEqual({ url: "https://relay.example.net", secret: "s3cret" });
  });

  it("names the secrets that aren't set", () => {
    expect(readRelay(env({}))).toEqual({
      missing:
        "No relay set up in Lovable yet (secrets CALLSLING_RELAY_URL, CALLSLING_RELAY_SECRET)",
    });
    expect(readRelay(env({ CALLSLING_RELAY_URL: "https://relay.example.net" }))).toEqual({
      missing: "No relay set up in Lovable yet (secret CALLSLING_RELAY_SECRET)",
    });
  });

  it("won't send the key and secret to an address that isn't HTTPS", () => {
    expect(
      readRelay(
        env({ CALLSLING_RELAY_URL: "http://relay.example.net", CALLSLING_RELAY_SECRET: "s" }),
      ),
    ).toEqual({
      missing: "The relay's address in Lovable (CALLSLING_RELAY_URL) must start with https://",
    });
  });
});

describe("probing the relay without reaching CallSling", () => {
  it("sends a GET carrying only the relay secret, and gives the relay's refusal of it", async () => {
    const { sent, fetch } = fakeRelay(() =>
      marked("refused", 405, { relay: "refused", reason: "Only POST is relayed" }),
    );

    expect(await probeRelay({ relay, fetch })).toEqual({
      kind: "refused",
      status: 405,
      reason: "Only POST is relayed",
    });
    expect(sent).toHaveLength(1);
    const headers = new Headers(sent[0]?.init.headers);
    expect(sent[0]?.url).toBe("https://relay.example.net/all-calls");
    expect(sent[0]?.init.method).toBe("GET");
    expect(headers.get("x-callsling-relay-secret")).toBe(relay.secret);
    expect(headers.get("authorizationtoken")).toBeNull();
    expect(sent[0]?.init.redirect).toBe("manual");
  });

  it("says our server didn't answer when the request fails", async () => {
    const { fetch } = fakeRelay(() => Promise.reject(new Error("connection refused")));

    expect(await probeRelay({ relay, fetch })).toEqual({
      kind: "no-relay",
      reason: "Our server didn't answer: connection refused",
    });
  });
});
