import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";

import type { Database } from "@/database.types";
import { createInvitedAccount } from "@/server/db";

import { local, newUser } from "../support/database";
import { onTeam } from "../team";

afterEach(() => vi.unstubAllEnvs());

it("refuses public signup without an invitation", async () => {
  const { url, publishableKey } = local();
  const client = createClient<Database>(url, publishableKey, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signUp({
    email: `${randomUUID()}@test.local`,
    password: randomUUID(),
  });
  expect(error?.code).toBe("signup_disabled");
  expect(data.user).toBeNull();
  expect(data.session).toBeNull();
});

it("creates an account only for a live invitation and joins with the invited role", async () => {
  const { url, publishableKey } = local();
  vi.stubEnv("SUPABASE_URL", url);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", publishableKey);
  const owner = await newUser();
  await onTeam(owner.id, "Owner", "owner");
  const { data, error } = await owner.db
    .from("invites")
    .insert({ role: "member" })
    .select("id, token")
    .single();
  if (error) throw new Error(error.message);
  const email = `${randomUUID()}@test.local`;
  const password = randomUUID();
  expect(await createInvitedAccount("x".repeat(24), email, password)).toBeNull();
  const made = await createInvitedAccount(data.token, email, password);
  expect(made?.error).toBeNull();
  const client = createClient<Database>(url, publishableKey, { auth: { persistSession: false } });
  const signed = await client.auth.signInWithPassword({ email, password });
  expect(signed.data.user?.id).toBe(made?.data.user?.id);
  const joined = await client.rpc("join_team", { link: data.token, name: "Invited" });
  expect(joined.error).toBeNull();
  expect((await client.rpc("my_role")).data).toBe("member");
  const removed = await owner.db.from("invites").delete().eq("id", data.id);
  if (removed.error) throw new Error(removed.error.message);
  expect(await createInvitedAccount(data.token, `${randomUUID()}@test.local`, password)).toBeNull();
});

it("refuses hosted account creation before contacting Auth", async () => {
  vi.stubEnv("SUPABASE_URL", "https://hosted.invalid");
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", "unused-publishable-key");
  await expect(
    createInvitedAccount("x".repeat(24), "unused@test.local", randomUUID()),
  ).rejects.toThrow("Hosted invitations");
});

it("allows only one Auth account per live invitation under contention", async () => {
  const { url, publishableKey } = local();
  vi.stubEnv("SUPABASE_URL", url);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", publishableKey);
  const owner = await newUser();
  await onTeam(owner.id, "Owner", "owner");
  const invite = await owner.db.from("invites").insert({ role: "member" }).select("token").single();
  if (invite.error) throw new Error(invite.error.message);
  const create = () =>
    createInvitedAccount(invite.data.token, randomUUID() + "@test.local", randomUUID());
  const results = await Promise.all([create(), create()]);
  expect(results.filter((result) => result?.data.user)).toHaveLength(1);
  expect((await create())?.data.user).toBeFalsy();
});

it("rolls back a failed registration and leaves no second login", async () => {
  const { url, publishableKey } = local();
  vi.stubEnv("SUPABASE_URL", url);
  vi.stubEnv("SUPABASE_PUBLISHABLE_KEY", publishableKey);
  const owner = await newUser();
  await onTeam(owner.id, "Owner", "owner");
  const invite = await owner.db.from("invites").insert({ role: "member" }).select("token").single();
  if (invite.error) throw new Error(invite.error.message);
  const link = invite.data.token;
  expect((await createInvitedAccount(link, owner.email, randomUUID()))?.error).toBeTruthy();
  const credentials = [0, 1].map(() => ({
    email: randomUUID() + "@test.local",
    password: randomUUID(),
  }));
  const attempts = await Promise.all(
    credentials.map(({ email, password }) => createInvitedAccount(link, email, password)),
  );
  expect(attempts.filter((result) => result?.data.user)).toHaveLength(1);
  for (const [index, login] of credentials.entries()) {
    const client = createClient<Database>(url, publishableKey, { auth: { persistSession: false } });
    const signed = await client.auth.signInWithPassword(login);
    if (attempts[index]?.data.user) {
      expect(signed.data.user?.email).toBe(login.email);
    } else {
      expect(signed.error?.code).toBe("invalid_credentials");
      expect(signed.data.user).toBeNull();
    }
  }
});
