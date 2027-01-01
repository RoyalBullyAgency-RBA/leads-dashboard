import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("I compare client metrics across periods and tracking numbers", async ({ page, shot }) => {
  const user = await newTeammate("Stefan", "member");
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  const id = "01234567-1234-4567-8123-012345678901";
  await db.from("clients").insert({ id, name: "Bluebonnet HVAC" }).throwOnError();
  await db
    .from("callsling_companies")
    .insert({ company_id: "17", company_name: "Bluebonnet", client_id: id })
    .throwOnError();
  const messages = ["I need an AC repair", "Please call back", "We offer SEO services", "Hello"];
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
          read_at: "2026-12-1" + (4 - i) + "T12:00:00Z",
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
      ["2026-10-01", "2026-11-08", "2026-12-03", "2026-12-04", "2026-12-09"].map((date, i) => {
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
      }),
    )
    .throwOnError();
  await page.goto("/clients/" + id + "/leads?end=2026-12-15");
  await signIn(page, user);
  await page.getByRole("link", { name: "Overview" }).click();
  await expect(page.getByText(/2 of 4 contacts/)).toBeVisible();
  await expect(page.getByText("+3 vs 1", { exact: true })).toBeVisible();
  await expect(page.getByText("+1 vs 1", { exact: true })).toBeVisible();
  const tracking = page
    .locator("div")
    .filter({ has: page.getByText("5125550110", { exact: true }) })
    .locator("> strong");
  await expect(tracking).toHaveText("1 · 1 previous");
  await expect(page.getByRole("heading", { level: 2 })).toHaveText([
    "Lead activity",
    "Call volume",
    "Inquiries by tracking number",
  ]);
  await shot("overview");
  await page.getByRole("button", { name: "This month" }).click();
  await expect(page.getByLabel("From", { exact: true })).toBeVisible();
  await shot("period");
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  await page.route("**/_serverFn/**", async (route) => {
    reads++;
    if (reads === 1) await held;
    await route.continue();
  });
  await page.getByRole("link", { name: "Last month", exact: true }).click();
  try {
    await expect(page.getByRole("status").filter({ hasText: "Loading overview" })).toBeVisible();
    expect(reads).toBe(1);
  } finally {
    release();
  }
  await expect(
    page.getByText("1 call including repeats · 1 previous", { exact: true }),
  ).toBeVisible();
  await expect(tracking).toHaveText("1 · 1 previous");
  await expect(page.getByText("Unchanged", { exact: true })).toHaveCount(4);
  await shot("comparison");
  await page.getByRole("button", { name: "Last month" }).click();
  await page.getByRole("link", { name: "This month", exact: true }).click();
  await expect(page.getByText("Unknown line")).toBeVisible();
  await page.getByText("Call volume", { exact: true }).scrollIntoViewIfNeeded();
  await expect(page.getByText("Google Ads")).toBeVisible();
  await expect(page.getByText(/3 calls including repeats/)).toBeVisible();
  await shot("charts");
  // Start the delayed request test with a cold route cache.
  await page.reload();
  await expect(page.getByText(/3 calls including repeats/)).toBeVisible();
  await page.getByRole("button", { name: "This month" }).click();
  let resume = () => {};
  const delayed = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const older = page.waitForRequest("**/_serverFn/**");
  await page.route(
    "**/_serverFn/**",
    async (route) => {
      await delayed;
      await route.continue();
    },
    { times: 1 },
  );
  await page.getByRole("link", { name: "Last month", exact: true }).click();
  try {
    await expect(page.getByText("Loading overview…")).toBeVisible();
    await page.getByRole("link", { name: "All time" }).click();
    await expect(page.getByText(/5 calls including repeats/)).toBeVisible();
  } finally {
    resume();
  }
  await (await older).response();
  await expect(page.getByRole("button", { name: "All time" })).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("1970");
  await expect(page.getByText("2026-10-01", { exact: true })).toBeVisible();
});
test("I select a category and follow a recent contact into Leads", async ({ page, shot }) => {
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
  let reads = 0;
  page.on("request", (request) => {
    if (request.url().includes("/_serverFn/")) reads++;
  });
  await page.getByRole("button", { name: /^Unclear 0\b/ }).click();
  await expect(tab("Unclear 0")).toHaveAttribute("aria-selected", "true");
  await tab("All 7").click();
  await expect(page.getByText("(254) 555-5806")).toBeVisible();
  await tab("All 7").press("ArrowLeft");
  await expect(tab("Spam 6")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByText("(254) 555-5800")).toHaveCount(0);
  await expect(page.getByText("(254) 555-5805")).toBeVisible();
  await expect(page.getByRole("tabpanel").getByRole("link")).toHaveCount(5);
  expect(reads).toBe(0);
  await shot("activity");
  await page.getByText("(254) 555-5805").click();
  await expect(
    page
      .getByRole("region", { name: "Conversation timeline" })
      .getByText("We offer SEO services 5"),
  ).toBeVisible();
  await shot("review");
  await page.goBack();
  await expect(tab("Spam 6")).toHaveAttribute("aria-selected", "true");
  await page.getByRole("link", { name: "View all" }).click();
  await expect(page.getByText("(254) 555-5800").first()).toBeVisible();
  await expect(page).toHaveURL(/month=2026-12/);
  await expect(page.getByText("(254) 555-5806")).toHaveCount(0);
  await shot("all-spam");
});
