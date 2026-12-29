// Invite links: who may make, read and revoke one, and joining the team by one. Each acts as their
// own user.
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import type { Database } from "@/database.types";

import { local, newUser, type TestUser } from "../support/database";
import { onTeam, type Role } from "../team";

async function teammate(role: Role): Promise<TestUser> {
  const user = await newUser();
  await onTeam(user.id, `A ${role}`, role);
  return user;
}

async function linkFor(maker: TestUser, role: Role): Promise<{ id: string; token: string }> {
  const { data, error } = await maker.db
    .from("invites")
    .insert({ role })
    .select("id, token")
    .single();
  if (error) throw new Error(error.message);
  return data;
}

/** The data API as someone who isn't signed in, as a visitor's browser would be. */
function visitor() {
  const { url, publishableKey } = local();
  return createClient<Database>(url, publishableKey, { auth: { persistSession: false } });
}

describe("invites", () => {
  it("lets an owner make a link for every role, with a token of its own", async () => {
    const owner = await teammate("owner");
    const links = await Promise.all(
      (["owner", "admin", "member"] as const).map((role) => linkFor(owner, role)),
    );
    expect(new Set(links.map((link) => link.token)).size).toBe(3);
    for (const { token } of links) expect(token).toMatch(/^[A-Za-z0-9_-]{24}$/);
  });

  it("lets an admin make an admin's or a member's link, and no owner's", async () => {
    const admin = await teammate("admin");
    await linkFor(admin, "admin");
    await linkFor(admin, "member");
    const { error } = await admin.db.from("invites").insert({ role: "owner" });
    expect(error?.message).toMatch(/row-level security/);
  });

  it("doesn't let a member, or an account that isn't on the team, make a link", async () => {
    const member = await teammate("member");
    const stranger = await newUser();
    for (const user of [member, stranger]) {
      const { error } = await user.db.from("invites").insert({ role: "member" });
      expect(error?.message).toMatch(/row-level security/);
    }
  });

  it("shows an owner every link, an admin no owner's, and a member none", async () => {
    const owner = await teammate("owner");
    const admin = await teammate("admin");
    const member = await teammate("member");
    const forOwner = await linkFor(owner, "owner");
    const forMember = await linkFor(owner, "member");
    const ids = [forOwner.id, forMember.id];
    const seenBy = async (user: TestUser) => {
      const { data, error } = await user.db.from("invites").select("id").in("id", ids);
      expect(error).toBeNull();
      return (data ?? []).map((row) => row.id).sort();
    };
    expect(await seenBy(owner)).toEqual([...ids].sort());
    expect(await seenBy(admin)).toEqual([forMember.id]);
    expect(await seenBy(member)).toEqual([]);
  });

  it("lets an admin revoke a member's link but not an owner's", async () => {
    const owner = await teammate("owner");
    const admin = await teammate("admin");
    const forOwner = await linkFor(owner, "owner");
    const forMember = await linkFor(owner, "member");
    const revoked = await admin.db
      .from("invites")
      .delete()
      .in("id", [forOwner.id, forMember.id])
      .select("id");
    expect(revoked.error).toBeNull();
    expect(revoked.data).toEqual([{ id: forMember.id }]);
    const left = await owner.db.from("invites").select("id").eq("id", forOwner.id);
    expect(left.data).toEqual([{ id: forOwner.id }]);
  });

  it("doesn't let a member revoke a link", async () => {
    const owner = await teammate("owner");
    const member = await teammate("member");
    const link = await linkFor(owner, "member");
    const { data, error } = await member.db.from("invites").delete().eq("id", link.id).select("id");
    expect(error).toBeNull();
    expect(data).toEqual([]);
  });

  it("tells anyone with a link its role, and nothing for a revoked or mistyped one", async () => {
    const owner = await teammate("owner");
    const link = await linkFor(owner, "admin");
    expect((await visitor().rpc("invite_role", { link: link.token })).data).toBe("admin");
    expect((await visitor().rpc("invite_role", { link: `${link.token}x` })).data).toBeNull();
    await owner.db.from("invites").delete().eq("id", link.id);
    expect((await visitor().rpc("invite_role", { link: link.token })).data).toBeNull();
  });

  it("grants the invited role once and rejects replay", async () => {
    const owner = await teammate("owner");
    const link = await linkFor(owner, "admin");
    const first = await newUser();
    const joined = await first.db.rpc("join_team", { link: link.token, name: "  Priya Nair " });
    expect(joined).toMatchObject({ error: null, data: "admin" });
    const row = await first.db.from("teammates").select("name, role").eq("user_id", first.id);
    expect(row.data).toEqual([{ name: "Priya Nair", role: "admin" }]);

    const second = await newUser();
    expect(
      (await second.db.rpc("join_team", { link: link.token, name: "Sam" }).throwOnError()).data,
    ).toBeNull();
    expect(
      (await visitor().rpc("invite_role", { link: link.token }).throwOnError()).data,
    ).toBeNull();
    expect(
      (await owner.db.from("invites").select("id").eq("id", link.id).throwOnError()).data,
    ).toEqual([]);
    const third = await newUser();
    expect((await third.db.rpc("join_team", { link: link.token, name: "Lee" })).data).toBeNull();
    const none = await third.db.from("teammates").select("user_id").eq("user_id", third.id);
    expect(none.data).toEqual([]);
  });

  it("keeps the role of someone already on the team who opens a link", async () => {
    const owner = await teammate("owner");
    const member = await teammate("member");
    const link = await linkFor(owner, "owner");
    expect((await member.db.rpc("join_team", { link: link.token, name: "Me" })).data).toBe(
      "member",
    );
  });

  it("lets nobody join who isn't signed in", async () => {
    const owner = await teammate("owner");
    const link = await linkFor(owner, "member");
    const { error } = await visitor().rpc("join_team", { link: link.token, name: "Nobody" });
    expect(error?.message).toMatch(/permission denied/);
  });
});

it("serializes simultaneous redemptions and preserves an invite after a failed write", async () => {
  const owner = await teammate("owner");
  const { token: link } = await linkFor(owner, "member");
  const users = await Promise.all([newUser(), newUser()]);
  expect((await users[0].db.rpc("join_team", { link, name: "   " })).error).not.toBeNull();
  const results = await Promise.all(
    users.map((user) => user.db.rpc("join_team", { link, name: "Test" }).throwOnError()),
  );
  expect(results.filter((x) => x.data === "member")).toHaveLength(1);
  expect(results.filter((x) => x.data === null)).toHaveLength(1);
});
it("expires at the exact 24 hour boundary", async () => {
  const created = "2026-12-01T00:00:00Z";
  for (const checked_at of [
    "2026-12-01T23:59:59.999Z",
    "2026-12-02T00:00:00Z",
    "2026-12-02T00:00:01Z",
  ]) {
    expect(
      (await visitor().rpc("invite_active", { created, checked_at }).throwOnError()).data,
    ).toBe(checked_at.startsWith("2026-12-01"));
  }
});

it("advertises mail invitations only while the link is valid", async () => {
  const owner = await teammate("owner");
  const link = await linkFor(owner, "admin");
  const available = async () =>
    (await visitor().rpc("mail_invite_role", { link: link.token }).throwOnError()).data;
  expect(await available()).toBe("admin");
  await owner.db.from("invites").delete().eq("id", link.id).throwOnError();
  expect(await available()).toBeNull();
});
