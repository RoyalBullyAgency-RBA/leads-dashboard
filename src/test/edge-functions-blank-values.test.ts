// @vitest-environment node
// Pins how the edge functions treat an empty string, a zero and a missing value, where a
// conditional reads one.
import { describe, expect, it } from "vitest";

import { readRelay } from "../../supabase/functions/_shared/callsling-api";
import { messageIn } from "../../supabase/functions/_shared/callsling-health";
import { keyHint } from "../../supabase/functions/_shared/callsling-keys";
import {
  audioSourceOf,
  handleRecordingsRequest,
  runRecordings,
  type RecordingsRequestDeps,
} from "../../supabase/functions/_shared/callsling-recordings";
import { handleHistoryLoad } from "../../supabase/functions/_shared/callsling-rows";
import {
  emptySyncState,
  handleSyncRequest,
  runSync,
  type SyncRequestDeps,
} from "../../supabase/functions/_shared/callsling-sync";
import { handleCallSlingWebhook } from "../../supabase/functions/_shared/callsling-webhook";
import { handleStaffAdd, type StaffAddDeps } from "../../supabase/functions/_shared/staff-add";
import { staffCaller } from "../../supabase/functions/_shared/staff";

const env = (values: Record<string, string>) => (name: string) => values[name];

const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("https://example.supabase.co/functions/v1/any", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });

const staff = () => Promise.resolve({ email: "staff@example.com", staff: true });

describe("a blank relay setting", () => {
  it("counts as not set", () => {
    expect(readRelay(env({ CALLSLING_RELAY_URL: "  ", CALLSLING_RELAY_SECRET: "" }))).toEqual({
      missing:
        "No relay set up in Lovable yet (secrets CALLSLING_RELAY_URL, CALLSLING_RELAY_SECRET)",
    });
  });

  it("counts an address of only slashes as not set", () => {
    expect(readRelay(env({ CALLSLING_RELAY_URL: " // ", CALLSLING_RELAY_SECRET: "s" }))).toEqual({
      missing: "No relay set up in Lovable yet (secret CALLSLING_RELAY_URL)",
    });
  });
});

describe("an empty key", () => {
  it("has no hint", () => {
    expect(keyHint("")).toBeNull();
  });
});

describe("an empty message from CallSling", () => {
  it("isn't a message", () => {
    expect(messageIn({ message: "  ", error: { message: "" } })).toBeNull();
    expect(messageIn({ message: "", error: "Bad page" })).toBe("Bad page");
  });

  it("doesn't count as a rate limit, so the page fails on what it lacks", async () => {
    const run = await runSync(emptySyncState(), {
      call: () =>
        Promise.resolve({
          kind: "answered",
          status: 200,
          body: JSON.stringify({ error: { code: 1013, message: "" } }),
        }),
      store: () => Promise.resolve(0),
      save: () => Promise.resolve(),
      now: () => 0,
      sleep: () => Promise.resolve(),
    });

    expect(run.outcome).toBe("failed");
    expect(run.message).toBe(
      "CallSling answered 200, but all-calls today page 1 isn't a page CallSling answered with success",
    );
    expect(run.state.pausedUntil).toBeNull();
  });
});

describe("an empty recording address", () => {
  it("is skipped for the next player", () => {
    expect(
      audioSourceOf(
        '<source src=""><audio src="/a.wav"></audio>',
        "https://callsling.example/recording/1",
      ),
    ).toBe("https://callsling.example/a.wav");
  });
});

describe("a recordings run that copied nothing", () => {
  it("says nothing was waiting", async () => {
    const run = await runRecordings({
      claim: () => Promise.resolve(null),
      fetch: () => Promise.reject(new Error("not called")),
      keep: () => Promise.resolve(),
      stored: () => Promise.resolve(),
      failed: () => Promise.resolve(),
      now: () => 0,
      sleep: () => Promise.resolve(),
    });

    expect(run).toEqual({
      outcome: "done",
      stored: 0,
      failed: 0,
      message: "No recording was waiting.",
    });
  });
});

describe("an empty ticket", () => {
  it("doesn't start the recordings run", async () => {
    const redeemed: string[] = [];
    const deps: RecordingsRequestDeps = {
      redeem: (ticket) => {
        redeemed.push(ticket);
        return Promise.resolve(true);
      },
      recordHealth: () => Promise.resolve(),
      claim: () => Promise.resolve(null),
      fetch: () => Promise.reject(new Error("not called")),
      keep: () => Promise.resolve(),
      stored: () => Promise.resolve(),
      failed: () => Promise.resolve(),
      now: () => 0,
      sleep: () => Promise.resolve(),
    };

    const response = await handleRecordingsRequest(post({ ticket: "" }), deps);

    expect(response.status).toBe(401);
    expect(redeemed).toEqual([]);
  });

  it("doesn't start the sync", async () => {
    const redeemed: string[] = [];
    const deps: SyncRequestDeps = {
      redeem: (ticket) => {
        redeemed.push(ticket);
        return Promise.resolve(true);
      },
      claim: () => Promise.resolve(null),
      relay: () => ({ missing: "not called", link: "relay-secret" }),
      finish: () => Promise.resolve(),
      signatureKeySet: () => true,
      record: () => Promise.resolve(),
      store: () => Promise.resolve(0),
      save: () => Promise.resolve(),
      now: () => 0,
      sleep: () => Promise.resolve(),
    };

    const response = await handleSyncRequest(post({ ticket: "" }), deps);

    expect(response.status).toBe(401);
    expect(redeemed).toEqual([]);
  });
});

describe("a history page with no rows", () => {
  it("stores nothing and counts zero", async () => {
    const stored: unknown[] = [];
    const response = await handleHistoryLoad(
      post(
        {
          pages: [
            {
              endpoint: "all-calls",
              read_at: "2026-01-01T00:00:00Z",
              body: JSON.stringify({ status: "success", data: { calls: [] } }),
            },
          ],
        },
        { authorization: "Bearer staff-token" },
      ),
      {
        whoIs: staff,
        store: (rows) => {
          stored.push(rows);
          return Promise.resolve(rows.length);
        },
      },
    );

    expect(await response.json()).toEqual({
      pages: [{ endpoint: "all-calls", rows: 0, stored: 0 }],
    });
    expect(stored).toEqual([]);
  });
});

describe("the webhook", () => {
  const deliver = (key: string | null, signature: string) =>
    handleCallSlingWebhook(
      new Request("https://example.supabase.co/functions/v1/callsling-webhook", {
        method: "POST",
        headers: { "x-signature": signature },
        body: "{}",
      }),
      {
        signatureKey: () => Promise.resolve(key),
        store: () => Promise.resolve(),
        refused: () => Promise.resolve(),
      },
    );

  it("treats an empty signature key as not set", async () => {
    const response = await deliver("", "abc");
    expect(response.status).toBe(503);
    expect(await response.text()).toBe("No signature key set in Lovable yet");
  });

  it("treats a blank X-Signature as missing", async () => {
    const response = await deliver("key", "  ");
    expect(response.status).toBe(401);
    expect(await response.text()).toBe("No X-Signature header");
  });
});

describe("an empty authorization header", () => {
  it("asks no one who it is, and asks to sign in", async () => {
    const asked: string[] = [];
    const answer = await staffCaller(post({}, { authorization: "" }), (token) => {
      asked.push(token);
      return staff();
    });

    expect(answer).toEqual({ status: 401, error: "Sign in first" });
    expect(asked).toEqual([]);
  });
});

describe("adding staff with an empty password", () => {
  it("invites them instead of making the account", async () => {
    const created: string[] = [];
    const invited: string[] = [];
    const deps: StaffAddDeps = {
      whoIs: staff,
      addExisting: () =>
        Promise.resolve(invited.length === 0 ? null : { added: true, confirmed: false }),
      create: (email) => {
        created.push(email);
        return Promise.resolve();
      },
      invite: (email) => {
        invited.push(email);
        return Promise.resolve();
      },
    };

    const response = await handleStaffAdd(
      post({ email: "new@example.com", password: "" }, { authorization: "Bearer staff-token" }),
      deps,
    );

    expect(await response.json()).toEqual({ outcome: "invited" });
    expect(created).toEqual([]);
    expect(invited).toEqual(["new@example.com"]);
  });
});
