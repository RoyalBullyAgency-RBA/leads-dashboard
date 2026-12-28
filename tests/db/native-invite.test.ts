import { createClient } from "@supabase/supabase-js";
import { randomUUID, createHash } from "node:crypto";
import { expect, it } from "vitest";
import type { Database } from "@/database.types";
import { local, newUser } from "../support/database";
import { onTeam } from "../team";
import { onlyEmailTo } from "../support/mailbox";

it("reserves one account, confirms through Auth's local mailbox and grants one membership", async () => {
  const owner = await newUser();
  await onTeam(owner.id, "Owner", "owner");
  const { data: invite } = await owner.db
    .from("invites")
    .insert({ role: "member" })
    .select()
    .single()
    .throwOnError();
  const { url, secretKey, publishableKey } = local();
  const admin = createClient<Database>(url, secretKey, { auth: { persistSession: false } }).auth
    .admin;
  const options = {
    data: { mail_invitation: createHash("sha256").update(invite.token).digest("hex") },
  };
  const email = randomUUID() + "@test.local";
  const sent = await admin.inviteUserByEmail(email, options);
  expect(sent.error).toBeNull();
  expect(sent.data.user?.email_confirmed_at).toBeFalsy();
  const other = await newUser();
  expect((await other.db.rpc("pending_mail_invite").throwOnError()).data).toBeNull();
  const stolen = await other.db
    .rpc("join_team", { link: invite.token, name: "Wrong account" })
    .throwOnError();
  expect(stolen.data).toBeNull();
  expect((await other.db.rpc("my_role").throwOnError()).data).toBeNull();
  const second = await admin.inviteUserByEmail(randomUUID() + "@test.local", options);
  expect(second.error).toBeTruthy();
  expect(second.data.user).toBeNull();
  const { html } = await onlyEmailTo(email);
  const href = html.match(/href="([^"]+)"/)?.[1]?.replaceAll("&amp;", "&");
  if (!href || new URL(href).origin !== new URL(url).origin)
    throw Error("Expected a local Auth confirmation");
  const result = await fetch(href, { redirect: "manual" });
  const redirect = result.headers.get("location");
  if (!redirect) throw Error("Missing confirmation redirect");
  const access = new URLSearchParams(new URL(redirect).hash.slice(1)).get("access_token");
  if (!access) throw Error("Missing session");
  const member = createClient<Database>(url, publishableKey, {
    auth: { persistSession: false },
    global: { headers: { Authorization: "Bearer " + access } },
  });
  expect((await member.rpc("pending_mail_invite").throwOnError()).data).toBe(invite.token);
  expect((await member.rpc("my_role").throwOnError()).data).toBeNull();
  const join = () =>
    member.rpc("join_team", { link: invite.token, name: "New member" }).throwOnError();
  expect((await join()).data).toBe("member");
  expect((await join()).data).toBeNull();
  expect((await member.rpc("pending_mail_invite").throwOnError()).data).toBeNull();
});
