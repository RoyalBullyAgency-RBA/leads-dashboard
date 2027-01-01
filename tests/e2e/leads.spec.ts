import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("I open Leads and see one conversation per active contact", async ({ page, shot }) => {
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
  await page.goto("/clients/" + id + "/leads?end=2026-12-15");
  await signIn(page, user);
  await expect(page.getByText("2 conversations", { exact: true })).toBeVisible();
  await expect(page.getByText("(254) 555-5800")).toHaveCount(1);
  await expect(page.getByText("Inquiry", { exact: true })).toBeVisible();
  await expect(page.getByText("Unclear", { exact: true })).toBeVisible();
  await expect(page.getByText("We offer SEO services")).toHaveCount(0);
  await shot("leads");
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route("**/_serverFn/**", async (route) => {
    requests++;
    await held;
    await route.continue();
  });
  await page.getByRole("link", { name: "Show Spam and Other" }).click();
  try {
    await expect(page.getByText("Loading conversations…")).toBeVisible();
    expect(requests).toBe(1);
  } finally {
    release();
  }
  await expect(page.getByText("We offer SEO services")).toBeVisible();
  await page.getByRole("link", { name: "Hide Spam and Other" }).click();
  await expect(page.getByText("2 conversations", { exact: true })).toBeVisible();
  expect(requests).toBe(2);
  await page.getByRole("link", { name: "Show Spam and Other" }).click();
  await expect(page.getByText("We offer SEO services")).toBeVisible();
  await page.getByRole("button", { name: "This month" }).click();
  await expect(page.getByRole("link", { name: /Last \d+ days/ })).toHaveCount(0);
  await page.getByRole("link", { name: "All time" }).click();
  await expect(page.getByRole("button", { name: "All time" })).toBeVisible();
  await expect(page.getByText("We offer SEO services")).toBeVisible();
  await expect(page.getByRole("main")).not.toContainText("1970");
  await shot("changed-period");
});

test("I find a contact by number and narrow Leads to matching activity", async ({ page, shot }) => {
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
    .from("callsling_numbers")
    .insert([
      {
        tracking_number_id: "45",
        company_id: "17",
        phone_number: "2545559998",
        source: "Local Services Ads",
      },
      {
        tracking_number_id: "44",
        company_id: "17",
        phone_number: "2545559999",
        source: "Google Ads",
      },
    ])
    .throwOnError();
  await db
    .from("callsling_api_rows")
    .insert(
      Array.from({ length: 28 }, (_, i) => {
        const callsling_id = String(i + 1);
        const payload = {
          call_id: callsling_id,
          tracking_number_id: i === 1 ? "45" : "44",
          caller_phone_number: String(2545555800 + i),
          direction: i === 0 ? "inbound" : "outbound",
          call_status: i === 0 ? "missed" : "no answer",
          notes: "Copper duct",
          transcript: [
            {
              speaker: "customer",
              text: ["I need an AC repair", "We offer SEO services", "My invoice"][i] ?? "Hello",
            },
          ],
        };
        return {
          kind: "call",
          feed: "history",
          callsling_id,
          payload,
          body: JSON.stringify(payload),
          read_at: i === 0 ? "2026-12-12T12:00:00Z" : "2026-12-13T12:00:00Z",
        };
      }),
    )
    .throwOnError();
  await db
    .from("callsling_recordings")
    .insert(
      ["1", "2"].map((call_id) => ({
        call_id,
        recording_url: "https://example.invalid/audio",
        stored_at: "2026-12-14",
      })),
    )
    .throwOnError();
  await page.goto("/clients/" + id + "/leads?end=2026-12-15");
  await signIn(page, user);
  const phone = page.getByText("(254) 555-5800");
  await expect(page.getByText("26 conversations", { exact: true })).toBeVisible();
  await expect(phone).toHaveCount(0);
  const search = page.getByRole("searchbox");
  await expect(search).toBeVisible();

  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let requests = 0;
  await page.route("**/_serverFn/**", async (route) => {
    requests++;
    if (requests === 1) await held;
    await route.continue();
  });
  const earlier = page.waitForResponse(
    (response) => response.url().includes("_serverFn") && response.url().includes("5803"),
  );
  await search.fill("2545555803");
  await expect(page.getByText("Loading conversations…")).toBeVisible();
  await expect.poll(() => requests).toBe(1);
  try {
    await search.fill("+1 (254) 555-5800");
    await expect(phone).toBeVisible();
    expect(requests).toBe(2);
  } finally {
    release();
  }
  await earlier;
  await expect(search).toHaveValue("+1 (254) 555-5800");
  await search.fill("2545555800");
  await expect(page).toHaveURL(/2545555800/);
  await expect(phone).toBeVisible();
  await shot("search");
  await search.clear();
  await expect(page.getByText("26 conversations", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByLabel("Show hidden").check();
  const activity = page.getByRole("combobox", { name: "Activity", exact: true });
  await expect(page.getByText("28 conversations", { exact: true })).toBeVisible();
  await activity.selectOption("Recordings");
  await expect(page.getByText("2 conversations", { exact: true })).toBeVisible();
  await shot("filters");
  await page.keyboard.press("Escape");
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Remove Including hidden").click();
  await expect(page.getByText("1 conversation", { exact: true })).toBeVisible();
  await button("Filters 1").click();
  await activity.selectOption("Missed calls");
  await expect(page.getByText("Missed calls ×")).toBeVisible();
  await expect(phone).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(1);
  await page.getByRole("combobox", { name: "Source", exact: true }).selectOption("Google Ads");
  await expect(button("Remove Google Ads")).toBeVisible();
  await page.getByRole("combobox", { name: "Source" }).selectOption("Local Services Ads");
  await expect(page.getByText("No conversations match these filters.")).toBeVisible();
  await page.goBack();
  await expect(phone).toBeVisible();
  await button("Spam").click();
  await expect(page.getByText("No conversations match these filters.")).toBeVisible();
  await page.goBack();
  await expect(phone).toBeVisible();
  await button("Clear filters").click();
  await expect(button("Filters")).toBeVisible();
  await button("Spam").click();
  await expect(page.getByText("(254) 555-5801")).toBeVisible();
  await button("Other").click();
  await expect(page.getByText("(254) 555-5802")).toBeVisible();
  await button("Reset filters").click();
  await expect(button("Filters")).toBeVisible();
  await page.keyboard.press("Escape");
  await search.fill("service copper inquiry google missed repair");
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(phone).toBeVisible();
  await expect(page).toHaveURL(/end=2026-12-15/);
});
