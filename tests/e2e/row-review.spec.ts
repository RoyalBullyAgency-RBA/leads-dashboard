import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";
test("Latest activity and conversation summary", async ({ page, shot }) => {
  const user = await newTeammate("Stefan", "member");
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  const id = "01234567-1234-4567-8123-012345678901";
  await db.from("clients").insert({ id, name: "Bluebonnet HVAC" }).throwOnError();
  await db
    .from("callsling_companies")
    .insert({ company_id: "17", company_name: "Bluebonnet", client_id: id })
    .throwOnError();
  await db
    .from("callsling_api_rows")
    .insert(
      Array.from({ length: 7 }, (_, i) => {
        const callsling_id = String(i + 1);
        const payload = {
          text_id: callsling_id,
          company_id: "17",
          text_type: "inbound",
          text_body: i === 6 ? "My invoice" : "We offer SEO services " + i,
          sender_phone_number: "254555580" + i,
        };
        return {
          kind: "text",
          feed: "history",
          callsling_id,
          payload,
          body: JSON.stringify(payload),
          read_at: "2026-12-12T12:00:00Z",
        };
      }),
    )
    .throwOnError();
  await page.goto("/clients/" + id + "/overview?month=2026-12");
  await signIn(page, user);
  await expect(page.getByText("No matching contacts.")).toBeVisible();
  const tab = (name: string) => page.getByRole("tab", { name });
  await tab("Spam 6").click();
  await expect(page.getByRole("tabpanel").getByRole("link")).toHaveCount(5);
  await shot("activity-row");
  await expect
    .soft(page.getByRole("tabpanel").getByRole("link").first())
    .toContainText(/text|sms/i);
  await expect(page.getByRole("tabpanel").getByRole("link").first()).toContainText(
    "We offer SEO services 5",
  );
});
