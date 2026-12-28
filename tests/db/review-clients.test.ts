import type { Database } from "@/database.types";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it } from "vitest";
import { local, newUser } from "../support/database";

import { startOver } from "../../scripts/stack.ts";
beforeEach(() => startOver(process.env["LOCAL_SUPABASE_STACK"]));

it("supports the main listClients projection", async () => {
  const { url, secretKey } = local();
  const admin = createClient<Database>(url, secretKey);
  const staff = await newUser();
  await admin
    .from("teammates")
    .insert({ user_id: staff.id, name: "River", role: "owner" })
    .throwOnError();
  const { db } = staff;
  await admin.from("clients").insert({ name: "Harbor" }).throwOnError();
  const { data, error } = await db
    .from("clients")
    .select(
      "id, name, flag, active, trade, service_area, owner_name, created_at, jobs_crm, jobs_intake, jobs_access",
    )
    .eq("name", "Harbor");
  expect(error).toBeNull();
  expect(data).toHaveLength(1);
});
