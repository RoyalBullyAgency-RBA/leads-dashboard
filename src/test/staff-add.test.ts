// Adding someone to the staff list (#241, supabase/functions/_shared/staff-add.ts): only staff may,
// an existing account is added as it is, a new one is created with the password given or invited
// by email, and one whose invite was never accepted is invited again.
import { describe, expect, it } from "vitest";
import { handleStaffAdd, type StaffAddDeps } from "../../supabase/functions/_shared/staff-add";

const APP = "https://royal-bully-lead-hub.lovable.app";

// `unaccepted` are accounts whose invite was never accepted, their email unconfirmed.
function fake(accounts: string[] = [], onList: string[] = [], unaccepted: string[] = []) {
  const seen = {
    created: [] as [string, string][],
    invited: [] as [string, string | null][],
    added: [] as [string, string | null][],
  };
  const list = new Set(onList);
  const unconfirmed = new Set(unaccepted);
  const deps: StaffAddDeps = {
    whoIs: async (token) =>
      token === "staff-token"
        ? { email: "stefan@example.com", staff: true }
        : token === "outsider-token"
          ? { email: "stranger@example.com", staff: false }
          : null,
    addExisting: async (email, addedBy) => {
      const account = accounts.find((a) => a.toLowerCase() === email.toLowerCase());
      if (!account) return null;
      const confirmed = !unconfirmed.has(account);
      if (list.has(account)) return { added: false, confirmed };
      list.add(account);
      seen.added.push([account, addedBy]);
      return { added: true, confirmed };
    },
    create: async (email, password) => {
      accounts.push(email);
      seen.created.push([email, password]);
    },
    invite: async (email, redirectTo) => {
      if (!accounts.includes(email)) accounts.push(email);
      unconfirmed.add(email);
      seen.invited.push([email, redirectTo]);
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
      ...(token ? { authorization: `Bearer ${token}` } : {}),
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

  // Review 1 F3: with sign-up closed, an invite that was never accepted is the only way in, so Add
  // sends it again rather than answering "already".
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
    deps.invite = async () => {
      throw new Error("Email rate limit exceeded");
    };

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
    deps.invite = async () => {
      throw new Error("Email rate limit exceeded");
    };

    const response = await handleStaffAdd(post({ email: "new@example.com" }), deps);

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      error: "new@example.com wasn't added: Email rate limit exceeded",
    });
  });
});
