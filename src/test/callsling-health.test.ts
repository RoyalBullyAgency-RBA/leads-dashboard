// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  CHAIN,
  chainResults,
  relayProbeResults,
  type ChainCheck,
} from "../../supabase/functions/_shared/callsling-health";

const KEY = "CS-ABCDEFGHIJKLMNOP12";
const SECRET = "relay-secret-0123456789abcdef";
const secrets = [KEY, SECRET];

function statuses(check: ChainCheck) {
  return Object.fromEntries(chainResults(check, secrets).map((r) => [r.key, r.status]));
}

const answered = (status: number, body: unknown): ChainCheck => ({
  kind: "answer",
  answer: { kind: "answered", status, body: JSON.stringify(body) },
});

describe("the chain from the app to CallSling", () => {
  it("is our server, the relay secret, CallSling's allowlist, the API key and the rate limit, in that order", () => {
    expect(CHAIN).toEqual(["server", "relay-secret", "allowlist", "api-key", "rate-limit"]);
  });

  it("marks all five OK when CallSling answers", () => {
    const results = chainResults(answered(200, { status: "success", data: {} }), secrets);
    expect(results.map((r) => [r.system, r.key, r.status])).toEqual(
      CHAIN.map((key) => ["callsling", key, "ok"]),
    );
  });

  it("counts any other CallSling answer as passing the chain", () => {
    expect(Object.values(statuses(answered(500, { status: "error", message: "Oops" })))).toEqual([
      "ok",
      "ok",
      "ok",
      "ok",
      "ok",
    ]);
  });

  it("fails our server when it doesn't answer, or something other than the relay does", () => {
    const results = chainResults(
      {
        kind: "answer",
        answer: { kind: "no-relay", reason: "Our server didn't answer: timed out" },
      },
      secrets,
    );
    expect(results.map((r) => [r.key, r.status])).toEqual([
      ["server", "failed"],
      ["relay-secret", "not-reached"],
      ["allowlist", "not-reached"],
      ["api-key", "not-reached"],
      ["rate-limit", "not-reached"],
    ]);
    expect(results[0]?.message).toBe("Our server didn't answer: timed out");
    expect(results[1]?.message).toBe("Not reached: Our server failed first.");
  });

  it("fails the relay secret when the relay refuses the app", () => {
    const results = chainResults(
      {
        kind: "answer",
        answer: { kind: "refused", status: 401, reason: "Missing or wrong relay secret" },
      },
      secrets,
    );
    expect(results.map((r) => r.status)).toEqual([
      "ok",
      "failed",
      "not-reached",
      "not-reached",
      "not-reached",
    ]);
    expect(results[1]?.message).toBe(
      "Our server's relay refused the app (HTTP 401): Missing or wrong relay secret",
    );
    expect(results[4]?.message).toBe("Not reached: Relay secret failed first.");
  });

  it("fails the relay secret, and leaves our server not reached, when the relay isn't set up in Lovable", () => {
    const results = chainResults(
      {
        kind: "relay-missing",
        reason: "No relay set up in Lovable yet (secret CALLSLING_RELAY_URL)",
      },
      secrets,
    );
    expect(results.map((r) => r.status)).toEqual([
      "not-reached",
      "failed",
      "not-reached",
      "not-reached",
      "not-reached",
    ]);
    expect(results[0]?.message).toBe(
      "Not reached: nothing was sent, as the relay isn't set up in Lovable.",
    );
    expect(results[1]?.message).toBe("No relay set up in Lovable yet (secret CALLSLING_RELAY_URL)");
  });

  it("fails the allowlist when the relay couldn't reach CallSling", () => {
    expect(
      statuses({ kind: "answer", answer: { kind: "unreachable", reason: "Connection timed out" } }),
    ).toEqual({
      server: "ok",
      "relay-secret": "ok",
      allowlist: "failed",
      "api-key": "not-reached",
      "rate-limit": "not-reached",
    });
  });

  it("fails the allowlist when CallSling refuses our server's address", () => {
    const results = chainResults(
      answered(403, { status: "error", message: "Your server IP is not authorized" }),
      secrets,
    );
    expect(results.map((r) => r.status)).toEqual([
      "ok",
      "ok",
      "failed",
      "not-reached",
      "not-reached",
    ]);
    expect(results[2]?.message).toBe("CallSling answered 403: Your server IP is not authorized");
    expect(results[3]?.message).toBe("Not reached: CallSling's allowlist failed first.");
  });

  it("fails the API key when CallSling rejects it", () => {
    const results = chainResults(
      answered(200, {
        status: "error",
        error: { code: 1001, message: "HTTP Token: Access denied" },
      }),
      secrets,
    );
    expect(results.map((r) => r.status)).toEqual(["ok", "ok", "ok", "failed", "not-reached"]);
    expect(results[3]?.message).toBe("CallSling answered 200: HTTP Token: Access denied");
  });

  // CallSling did this from 2026-11-26 for any key from any address, while the page said the key
  // was accepted.
  it("fails the API key, as CallSling's own fault, when CallSling answers with an empty or non-JSON body", () => {
    for (const [body, said] of [
      ["", "an empty body"],
      ["<html>", "a body that isn't JSON"],
    ] as const) {
      const results = chainResults(
        { kind: "answer", answer: { kind: "answered", status: 200, body } },
        secrets,
      );
      expect(results.map((r) => r.status)).toEqual(["ok", "ok", "ok", "failed", "not-reached"]);
      expect(results[3]?.message).toBe(
        `CallSling answered 200 with ${said}, so its API is broken at CallSling's end and the key can't be checked.`,
      );
    }
  });

  it("fails the API key, and checks nothing before it, when no key is set in Lovable", () => {
    const results = chainResults(
      { kind: "no-api-key", reason: "No API key set in Lovable yet (secret CALLSLING_API_KEY)" },
      secrets,
    );
    expect(results.map((r) => [r.key, r.status])).toEqual([
      ["api-key", "failed"],
      ["rate-limit", "not-reached"],
    ]);
    expect(results[0]?.message).toBe("No API key set in Lovable yet (secret CALLSLING_API_KEY)");
  });

  it("marks the rate limit amber, with when the sync will retry, while CallSling has paused us", () => {
    for (const code of [1013, 1014]) {
      const results = chainResults(
        {
          kind: "answer",
          answer: {
            kind: "answered",
            status: 200,
            body: JSON.stringify({ error: { code, message: "Please try after 10 minutes." } }),
          },
          retryAt: "2026-10-22T15:10:00.000Z",
        },
        secrets,
      );
      expect(results.map((r) => r.status)).toEqual(["ok", "ok", "ok", "ok", "warn"]);
      expect(results[4]).toMatchObject({
        message: "CallSling's rate limit: Please try after 10 minutes.",
        retry_at: "2026-10-22T15:10:00.000Z",
      });
    }
  });

  it("never records the API key or the relay secret", () => {
    const checks: ChainCheck[] = [
      { kind: "answer", answer: { kind: "no-relay", reason: `Our server echoed ${SECRET}` } },
      { kind: "answer", answer: { kind: "refused", status: 401, reason: `wrong ${SECRET}` } },
      { kind: "answer", answer: { kind: "unreachable", reason: `key ${KEY}` } },
      answered(403, { message: `IP is not authorized for ${KEY}` }),
      answered(200, { error: { code: 1001, message: `Access denied for ${KEY}` } }),
      { kind: "relay-missing", reason: `missing ${SECRET}` },
    ];
    for (const check of checks) {
      const text = JSON.stringify(chainResults(check, secrets));
      expect(text).not.toContain(KEY);
      expect(text).not.toContain(SECRET);
    }
  });
});

describe("Check now's relay probe", () => {
  it.each([
    { kind: "refused", status: 401, reason: "Wrong relay secret" },
    { kind: "no-relay", reason: "Our server didn't answer: timed out" },
  ] as const)("words a $kind answer as the full-chain check does", (answer) => {
    const failed = (results: { status: string; message: string }[]) =>
      results.find((r) => r.status === "failed")?.message;
    expect(failed(relayProbeResults(answer, secrets))).toBe(
      failed(chainResults({ kind: "answer", answer }, secrets)),
    );
  });
});
