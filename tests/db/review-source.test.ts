import type { Database } from "@/database.types";
import { createClient } from "@supabase/supabase-js";
import { beforeEach, expect, it } from "vitest";
import { local, newUser } from "../support/database";

import { startOver } from "../../scripts/stack.ts";
beforeEach(() => startOver(process.env["LOCAL_SUPABASE_STACK"]));

it("keeps the inbound source when the number lacks a label", async () => {
  const { url, secretKey } = local();
  const admin = createClient<Database>(url, secretKey);
  const staff = await newUser();
  await admin
    .from("teammates")
    .insert({ user_id: staff.id, name: "River", role: "owner" })
    .throwOnError();
  const { db } = staff;
  const payload = {
    call_id: 824,
    direction: "Inbound",
    tracking_number_id: 825,
    tracking_phone_number: "5550124",
  };
  await admin
    .rpc("store_callsling_api_rows", {
      rows: [
        {
          kind: "call",
          callsling_id: "824",
          feed: "history",
          payload,
          body: JSON.stringify(payload),
          read_at: "2026-02-01T00:00:00Z",
        },
      ],
    })
    .throwOnError();
  const page = (await db.rpc("activity_page", { page_size: 100 }).throwOnError()).data;
  expect(page.find((e) => e.event_id === "call:824")?.source).toBe("5550124");
});
