import { describe, expect, it } from "vitest";
import { handleStaffAdd, type StaffAddDeps } from "../../supabase/functions/_shared/staff-add";

const APP = "https://royal-bully-lead-hub.lovable.app";

type Seen = {
  created: [string, string][];
  invited: [string, string | null][];
  added: [string, string | null][];
};

function fake(accounts: string[] = [], onList: string[] = [], unaccepted: string[] = []) {
  const seen: Seen = { created: [], invited: [], added: [] };
  const list = new Set(onList);
  const unconfirmed = new Set(unaccepted);
  const deps: StaffAddDeps = {
    whoIs: (token) =>
      Promise.resolve(
        token === "staff-token"
          ? { email: "stefan@example.com", staff: true }
          : token === "outsider-token"
            ? { email: "stranger@example.com", staff: false }
            : null,
      ),
    addExisting: (email, addedBy) => {
      const account = accounts.find((a) => a.toLowerCase() === email.toLowerCase());
      if (account === undefined) return Promise.resolve(null);
      const confirmed = !unconfirmed.has(account);
      if (list.has(account)) return Promise.resolve({ added: false, confirmed });
      list.add(account);
      seen.added.push([account, addedBy]);
      return Promise.resolve({ added: true, confirmed });
    },
    create: (email, password) => {
      accounts.push(email);
      seen.created.push([email, password]);
      return Promise.resolve();
    },
    invite: (email, redirectTo) => {
      if (!accounts.includes(email)) accounts.push(email);
      unconfirmed.add(email);
      seen.invited.push([email, redirectTo]);
      return Promise.resolve();
    },
  };
  return { deps, seen };
}

const post = (body: unknown, token: string | null = "staff-token") =>
  new Request("https://example.supabase.co/functions/v1/staff-add", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: APP,
      ...(token !== null ? { authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
  });

describe("staff-add", () => {
  it.each([
    ["no sign-in", null, 401, "Sign in first"],
    ["a token that isn't an account's", "publishable-key", 401, "Sign in first"],
    [
      "an account not on the staff list",
      "outsider-token",
      403,
      "Only Royal Bully staff can do this.",
    ],
  ])("refuses %s, adding nobody", async (_, token, status, error) => {
    const { deps, seen } = fake(["new@example.com"]);

    const response = await handleStaffAdd(post({ email: "new@example.com" }, token), deps);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(seen).toEqual({ created: [], invited: [], added: [] });
  });

  it("adds an existing account as it is, saying who added it", async () => {
    const { deps, seen } = fake(["Jamie@Example.com"]);

    const response = await handleStaffAdd(post({ email: " jamie@example.com " }), deps);

    expect(await response.json()).toEqual({ outcome: "added" });
    expect(seen.added).toEqual([["Jamie@Example.com", "stefan@example.com"]]);
    expect(seen.created).toEqual([]);
    expect(seen.invited).toEqual([]);
  });

  it("says when the account is on the list already", async () => {
    const { deps, seen } = fake(["jamie@example.com"], ["jamie@example.com"]);

    const response = await handleStaffAdd(post({ email: "jamie@example.com" }), deps);

    expect(await response.json()).toEqual({ outcome: "already" });
    expect(seen.added).toEqual([]);
  });

  it("sends the invite again to someone on the list who never accepted it", async () => {
    const { deps, seen } = fake(
      ["jamie@example.com"],
      ["jamie@example.com"],
      ["jamie@example.com"],
    );

    const response = await handleStaffAdd(post({ email: "jamie@example.com" }), deps);

    expect(await response.json()).toEqual({ outcome: "reinvited" });
    expect(seen.invited).toEqual([["jamie@example.com", APP]]);
    expect(seen.added).toEqual([]);
  });

  it("invites an account never accepted and not on the list, adding it", async () => {
    const { deps, seen } = fake(["jamie@example.com"], [], ["jamie@example.com"]);

    const response = await handleStaffAdd(post({ email: "jamie@example.com" }), deps);

    expect(await response.json()).toEqual({ outcome: "invited" });
    expect(seen.invited).toEqual([["jamie@example.com", APP]]);
    expect(seen.added).toEqual([["jamie@example.com", "stefan@example.com"]]);
  });

  it("says the invite wasn't sent again when Auth refuses it", async () => {
    const { deps } = fake(["jamie@example.com"], ["jamie@example.com"], ["jamie@example.com"]);
    deps.invite = () => Promise.reject(new Error("Email rate limit exceeded"));

    const response = await handleStaffAdd(post({ email: "jamie@example.com" }), deps);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error:
        "jamie@example.com is on the staff list, but the invite wasn't sent: Email rate limit exceeded",
    });
  });

  it("invites a new email to the app that asked, then adds it", async () => {
    const { deps, seen } = fake();

    const response = await handleStaffAdd(post({ email: "new@example.com" }), deps);

    expect(await response.json()).toEqual({ outcome: "invited" });
    expect(seen.invited).toEqual([["new@example.com", APP]]);
    expect(seen.created).toEqual([]);
    expect(seen.added).toEqual([["new@example.com", "stefan@example.com"]]);
  });

  it("creates a new account with the password given, sending no email", async () => {
    const { deps, seen } = fake();

    const response = await handleStaffAdd(
      post({ email: "new@example.com", password: "a-long-password" }),
      deps,
    );

    expect(await response.json()).toEqual({ outcome: "created" });
    expect(seen.created).toEqual([["new@example.com", "a-long-password"]]);
    expect(seen.invited).toEqual([]);
    expect(seen.added).toEqual([["new@example.com", "stefan@example.com"]]);
  });

  it.each([
    ["no email", {}, "Type their email address."],
    ["an email that isn't an address", { email: "jamie" }, "Type their email address."],
    [
      "a short password",
      { email: "new@example.com", password: "short" },
      "A password needs at least 8 characters.",
    ],
  ])("refuses %s, adding nobody", async (_, body, error) => {
    const { deps, seen } = fake();

    const response = await handleStaffAdd(post(body), deps);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error });
    expect(seen).toEqual({ created: [], invited: [], added: [] });
  });

  it("says why when the account can't be made", async () => {
    const { deps } = fake();
    deps.invite = () => Promise.reject(new Error("Email rate limit exceeded"));

    const response = await handleStaffAdd(post({ email: "new@example.com" }), deps);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "new@example.com wasn't added: Email rate limit exceeded",
    });
  });
});
