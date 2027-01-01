import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("I compare clients and switch into the right workspace", async ({ page, shot }) => {
  const user = await newTeammate("Stefan", "member");
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  const first = "01234567-1234-4567-8123-012345678901";
  const second = "01234567-1234-4567-8123-012345678902";
  await db
    .from("clients")
    .insert([
      { id: first, name: "Bluebonnet HVAC" },
      { id: second, name: "Prairie Roofing" },
    ])
    .throwOnError();
  await db
    .from("callsling_companies")
    .insert({ company_id: "17", company_name: "Bluebonnet", client_id: first })
    .throwOnError();
  const messages = [
    "I need an AC repair",
    "Please call back",
    "We offer SEO services",
    "Hello",
    "Hello",
    "We offer SEO services",
  ];
  await db
    .from("callsling_api_rows")
    .insert(
      messages.map((text_body, i) => {
        const callsling_id = String(i + 1);
        const payload = {
          text_id: callsling_id,
          company_id: "17",
          text_type: "inbound",
          text_body,
          sender_phone_number: i < 2 ? "12545555800" : "254555580" + i,
        };
        return {
          kind: "text",
          feed: "history",
          callsling_id,
          payload,
          body: JSON.stringify(payload),
          read_at: i < 4 ? "2026-12-1" + (4 - i) + "T12:00:00Z" : "2026-11-12T12:00:00Z",
        };
      }),
    )
    .throwOnError();
  await db
    .from("callsling_numbers")
    .insert({
      tracking_number_id: "74",
      company_id: "17",
      phone_number: "5125550110",
      source: "Google Ads",
    })
    .throwOnError();
  await db
    .from("callsling_api_rows")
    .insert(
      ["2026-10-01", "2026-11-08", "2026-11-09", "2026-12-03", "2026-12-04", "2026-12-09"].map(
        (date, i) => {
          const callsling_id = "call" + i;
          const payload = {
            call_id: callsling_id,
            tracking_number_id: "74",
            direction: "incoming",
            caller_phone_number: "2545555999",
            transcript: [{ speaker: "caller", text: "I need an estimate" }],
          };
          return {
            kind: "call",
            feed: "history",
            callsling_id,
            payload,
            body: JSON.stringify(payload),
            read_at: date + "T12:00:00Z",
          };
        },
      ),
    )
    .throwOnError();
  await page.goto("/dashboard?month=2026-12");
  await signIn(page, user);
  const card = page.getByRole("link", { name: /Prairie Roofing/ });
  const populated = page.getByRole("link", { name: /Bluebonnet HVAC/ });
  const main = page.getByRole("main");
  await expect(main).toContainText("Dec 1, 2026 – Dec 31, 2026 UTC");
  await expect(main).toContainText("Nov 1, 2026 – Nov 30, 2026");
  await expect(main).toContainText("2 inquiring contacts");
  await expect(card).toContainText("No data available");
  await expect(card).not.toContainText("0 inquiries");
  for (const metric of ["2 inquiries", "4 contacts", "3 calls", "1 more inquiry"]) {
    await expect(populated).toContainText(metric);
  }
  await shot("agency");
  await main.getByRole("button", { name: "2026-12" }).click();
  await expect(main.getByRole("button", { name: "Show month" })).toBeInViewport({ ratio: 1 });
  await main.getByRole("button", { name: "2026-12" }).click();
  const toggle = page.getByRole("button", { name: /Switch workspace/ });
  await toggle.click();
  const find = page.getByPlaceholder("Find a client");
  await expect(find).toBeVisible();
  await shot("switch");
  await find.fill("missing");
  await expect(page.getByText("No clients found")).toBeVisible();
  await find.fill("blue");
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  await page.route("**/_serverFn/**", async (route) => {
    reads++;
    await held;
    await route.continue();
  });
  await page
    .getByRole("banner")
    .getByRole("link", { name: /Bluebonnet/ })
    .click();
  await expect(page.getByText("Loading workspace…")).toBeVisible();
  await expect(toggle).toContainText("Agency");
  release();
  await expect(page).toHaveURL(new RegExp(first + "/overview\\?month=2026-12"));
  await expect(toggle).toContainText("Bluebonnet HVAC");
  expect(reads).toBe(1);
  await page.unroute("**/_serverFn/**");
  await expect(page.getByText(/2 of 4 contacts/)).toBeVisible();
  await shot("switched");
  await page.goBack();
  await card.click();
  await expect(toggle).toContainText("Prairie Roofing");
  await page.reload();
  await expect(toggle).toContainText("Prairie Roofing");
  await toggle.click();
  await page.getByRole("link", { name: "Agency (all clients)" }).click();
  await expect(card).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/clients/" + first + "/leads?month=2026-12&q=phone&all=true&report=old#spam");
  await expect(toggle).toContainText("Bluebonnet HVAC");
  await page.keyboard.press("Control+b");
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeVisible();
  await page.getByRole("button", { name: "Toggle sidebar" }).click();
  await expect(page.getByRole("dialog", { name: "Menu" })).toBeHidden();
  await toggle.click();
  await page.getByRole("banner").getByRole("link", { name: "Prairie Roofing" }).click();
  await expect(page).toHaveURL(new RegExp(second + "/leads\\?month=2026-12$"));
  await expect(toggle).toContainText("Prairie Roofing");
  await shot("narrow-leads");
});
