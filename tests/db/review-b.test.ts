import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it } from "vitest";
import { startOver } from "../../scripts/stack.ts";
import type { Database } from "@/database.types";
import { local, newUser } from "../support/database";

// Cutover depends on all existing Owners, including those created by other tests.
beforeEach(() => {
  startOver(process.env["LOCAL_SUPABASE_STACK"]);
});

function service() {
  const { url, secretKey } = local();
  return createClient<Database>(url, secretKey, { auth: { persistSession: false } });
}

it("cannot cut over a second approved list leaving two Owners", async () => {
  const db = service();
  const first = await newUser();
  const second = await newUser();
  await db
    .from("staff")
    .insert([first, second].map(({ id, email }) => ({ user_id: id, email })))
    .throwOnError();
  const approve = (id: string) =>
    db.rpc("bridge_staff", {
      approved: [{ user_id: id, role: "owner", name: "River" }],
    });
  await approve(first.id).throwOnError();
  expect((await approve(second.id)).error?.message).toMatch(/existing Owner/);
  const owners = await db
    .from("teammates")
    .select("user_id")
    .in("user_id", [first.id, second.id])
    .eq("role", "owner")
    .throwOnError();
  expect(owners.data).toEqual([{ user_id: first.id }]);
});

it("serializes concurrent cutovers without losing the unapproved identity", async () => {
  const db = service();
  const users = [await newUser(), await newUser()];
  await db
    .from("staff")
    .insert(users.map(({ id, email }) => ({ user_id: id, email })))
    .throwOnError();
  const results = await Promise.all(
    users.map(({ id }) =>
      db.rpc("bridge_staff", { approved: [{ user_id: id, role: "owner", name: "River" }] }),
    ),
  );
  expect(results.filter(({ error }) => !error)).toHaveLength(1);
  const pending = await db
    .from("pending_staff")
    .select("user_id")
    .in(
      "user_id",
      users.map(({ id }) => id),
    )
    .throwOnError();
  expect(pending.data).toEqual(
    users.filter((_, i) => results[i]?.error).map(({ id }) => ({ user_id: id })),
  );
});
