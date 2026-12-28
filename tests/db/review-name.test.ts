import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it } from "vitest";
import { startOver } from "../../scripts/stack.ts";
import type { Database } from "@/database.types";
import { local, newUser } from "../support/database";

// Cutover depends on all existing Owners, including those created by other tests.
beforeEach(() => {
  startOver(process.env["LOCAL_SUPABASE_STACK"]);
});

it("requires a nonblank name before approving the legacy Owner", async () => {
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey, { auth: { persistSession: false } });
  const { id, email } = await newUser();
  await db.from("staff").insert({ user_id: id, email }).throwOnError();
  const approve = (name: string) =>
    db.rpc("bridge_staff", { approved: [{ user_id: id, role: "owner", name }] });
  const result = await approve(" \t\n ");
  const rows = await db.from("teammates").select("name").eq("user_id", id).throwOnError();
  expect(rows.data).toEqual([]);
  expect(result.error).toBeTruthy();
  expect((await approve("\u00a0\u2028\ufeff")).error).toBeTruthy();
  await approve("\tRiver Lane\u3000").throwOnError();
  const owner = await db.from("teammates").select("name, role").eq("user_id", id).throwOnError();
  expect(owner.data).toEqual([{ name: "River Lane", role: "owner" }]);
});
