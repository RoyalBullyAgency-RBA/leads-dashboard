import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { beforeEach, expect, it } from "vitest";
import { startOver } from "../../scripts/stack.ts";
import type { Database } from "@/database.types";
import { local, newUser, signed } from "../support/database";
import { newAccount, sessionOf } from "../team";

// Cutover depends on all existing Owners, including those created by other tests.
beforeEach(() => {
  startOver(process.env["LOCAL_SUPABASE_STACK"]);
});

function service() {
  const { url, secretKey } = local();
  return createClient<Database>(url, secretKey, { auth: { persistSession: false } });
}

it("preserves the approved UUID and password, leaving unlisted staff out", async () => {
  const owner = await newAccount("River");
  const other = await newUser();
  const db = service();
  await db
    .from("staff")
    .insert([owner, other].map(({ id, email }) => ({ user_id: id, email })))
    .throwOnError();
  const row = { user_id: owner.id, role: "owner", name: "River" };
  for (const approved of [
    [],
    [row, row],
    [row, { ...row, role: "member" }],
    [{ ...row, name: " " }],
    [{ ...row, user_id: randomUUID() }],
    [{ ...row, role: "admin" }],
    [row, { ...row, user_id: other.id }],
  ]) {
    expect((await db.rpc("bridge_staff", { approved })).error).toBeTruthy();
  }
  expect((await other.db.rpc("bridge_staff", { approved: [row] })).error).toBeTruthy();
  await db.rpc("bridge_staff", { approved: [row] }).throwOnError();
  expect((await sessionOf(owner)).user.id).toBe(owner.id);
  expect(
    (await db.from("teammates").select("user_id,role,name").in("user_id", [owner.id, other.id]))
      .data,
  ).toEqual([row]);
  expect((await other.db.rpc("is_staff")).data).toBe(false);
  expect((await other.db.from("staff").select()).data).toEqual([]);
});

it("refuses an unconfirmed identity even with a signed token and valid invitation", async () => {
  const owner = await newUser();
  const db = service();
  const email = randomUUID() + "@test.local";
  const made = await db.auth.admin.createUser({ email, email_confirm: false });
  if (made.error) throw made.error;
  const id = made.data.user.id;
  await db.from("staff").insert({ user_id: id, email }).throwOnError();
  expect(
    (await db.rpc("bridge_staff", { approved: [{ user_id: id, name: "Jordan", role: "owner" }] }))
      .error,
  ).toBeTruthy();
  await db
    .from("teammates")
    .insert({ user_id: owner.id, name: "River", role: "owner" })
    .throwOnError();
  const { data: invite } = await owner.db
    .from("invites")
    .insert({ role: "member" })
    .select()
    .single()
    .throwOnError();
  const { url, publishableKey } = local();
  const client = createClient<Database>(url, publishableKey, {
    accessToken: () =>
      Promise.resolve(signed({ sub: id, role: "authenticated", aud: "authenticated", email })),
  });
  const args = { link: invite.token, name: "Jordan" };
  expect((await client.rpc("join_team", args)).data).toBeNull();
  expect((await client.from("teammates").select()).data).toEqual([]);
});

it("removes access in both directions, including private storage and old invite links", async () => {
  const db = service();
  const owner = await newUser();
  const manager = await newUser();
  const member = await newUser();
  await db
    .from("staff")
    .insert([owner, manager].map(({ id, email }) => ({ user_id: id, email })))
    .throwOnError();
  await db
    .rpc("bridge_staff", {
      approved: [
        { user_id: owner.id, name: "River", role: "owner" },
        { user_id: manager.id, name: "Lee", role: "admin" },
      ],
    })
    .throwOnError();
  const { data: invite } = await owner.db
    .from("invites")
    .insert({ role: "member" })
    .select()
    .single()
    .throwOnError();
  const args = { link: invite.token, name: "Jordan" };
  expect((await member.db.rpc("join_team", args)).data).toBe("member");
  expect((await member.db.rpc("is_staff")).data).toBe(true);
  expect((await member.db.from("staff").delete().eq("user_id", manager.id).select()).data).toEqual(
    [],
  );
  expect((await manager.db.from("staff").delete().eq("user_id", owner.id).select()).data).toEqual(
    [],
  );
  const bucket = "callsling-recordings";
  await db.storage.createBucket(bucket, { public: false });
  const path = member.id + ".bin";
  const bytes = new Uint8Array([1, 2, 3]);
  expect((await db.storage.from(bucket).upload(path, bytes)).error).toBeNull();
  const download = () => member.db.storage.from(bucket).download(path);
  expect((await download()).data?.size).toBe(bytes.length);
  await owner.db.rpc("remove_teammate", { teammate: member.id }).throwOnError();
  expect((await download()).data).toBeNull();
  expect((await member.db.rpc("join_team", args)).data).toBeNull();
  expect((await db.from("staff").select().eq("user_id", member.id)).data).toEqual([]);
  expect(
    (await owner.db.from("staff").delete().eq("user_id", manager.id).select("user_id")).data,
  ).toEqual([{ user_id: manager.id }]);
  for (const user of [manager, member]) {
    expect((await user.db.rpc("is_staff")).data).toBe(false);
    expect((await user.db.rpc("team")).error?.code).toBe("42501");
    expect((await user.db.from("teammates").select()).data).toEqual([]);
    expect((await user.db.from("staff").select()).data).toEqual([]);
    expect(
      (await user.db.from("staff").insert({ user_id: user.id, email: user.email })).error?.code,
    ).toBe("42501");
  }
});
