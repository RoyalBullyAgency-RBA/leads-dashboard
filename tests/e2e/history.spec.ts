import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("I open a conversation and return to the same place in Leads", async ({ page, shot }) => {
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
    .insert({
      company_id: "17",
      tracking_number_id: "42",
      phone_number: "2545559999",
      source: "Google Ads",
    })
    .throwOnError();
  const text = {
    tracking_number_id: "42",
    sender_phone_number: "2545555800",
    tracking_phone_number: "2545559999",
    direction: "inbound",
    text_body: "I need an AC repair",
  };
  await db
    .from("callsling_deliveries")
    .insert(
      [
        { ...text, sms_id: "1", sender_phone_number: "2545555801", text_body: "Please call back" },
        { ...text, sms_id: "2" },
        {
          ...text,
          sms_id: "3",
          direction: "outbound",
          sender_phone_number: "2545559999",
          tracking_phone_number: "2545555800",
          text_body: "Booked for tomorrow.",
        },
        { ...text, sms_id: "4", text_body: "Future repair request" },
      ].map((item, i) => {
        const payload = { event: "user.text", text: item };
        return {
          payload,
          body: JSON.stringify(payload),
          headers: {},
          received_at: "2026-12-" + [11, 13, 14, 16][i] + "T12:00:00Z",
        };
      }),
    )
    .throwOnError();
  await db
    .from("callsling_api_rows")
    .insert(
      ["incoming", "outgoing"].map((direction, i) => {
        const callsling_id = String(i + 1);
        const payload = {
          call_id: callsling_id,
          tracking_number_id: "42",
          caller_phone_number: "2545555800",
          direction,
          call_status: i ? "answered" : "missed",
          call_duration: i ? 75 : null,
        };
        return {
          kind: "call",
          feed: "history",
          callsling_id,
          payload,
          body: JSON.stringify(payload),
          read_at: i ? "2026-12-12T13:00:00Z" : "2026-10-01T12:00:00Z",
        };
      }),
    )
    .throwOnError();
  await page.setViewportSize({ width: 1440, height: 900 });
  const path = "/clients/" + id + "/leads?end=2026-12-15&q=254-555";
  await page.goto(path);
  await signIn(page, user);
  const first = page.getByRole("link", { name: /5801/ });
  const second = page.getByRole("link", { name: /5800/ });
  await expect(first).toBeVisible();
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  const media: string[] = [];
  page.on("request", (request) => {
    if (request.resourceType() === "media") media.push(request.url());
  });
  await page.route("**/_serverFn/**", async (route) => {
    if (++reads === 1) await held;
    await route.continue();
  });
  const panel = page.getByRole("complementary", { name: "Contact history" });
  const late = page.waitForResponse(
    (response) =>
      response.url().includes("_serverFn") &&
      decodeURIComponent(response.url()).includes("2545555801"),
  );
  try {
    await first.click();
    await expect(panel).toContainText("Loading history");
    await second.click();
    await expect(panel).toContainText("Booked for tomorrow.");
    expect(reads).toBe(2);
  } finally {
    release();
  }
  await late;
  const timeline = [
    /Incoming call.*missed.*Oct 1, 2026, 12:00 PM/,
    /Outgoing call.*answered.*1:15.*Dec 12, 2026, 1:00 PM/,
    /I need an AC repair.*Incoming text.*Dec 13, 2026, 12:00 PM/,
    /Booked for tomorrow.*Outgoing text.*Dec 14, 2026, 12:00 PM/,
  ];
  await expect(panel.getByRole("listitem")).toHaveText(timeline);
  await expect(panel).toContainText("Google Ads");
  await expect(panel).not.toContainText("Future repair request");
  await expect(second).toBeInViewport();
  await expect(page.locator("article a[aria-expanded=true]")).toHaveCount(1);
  await shot("history");
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await page.setViewportSize({ width: 1100, height: 800 });
  await second.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Booked for tomorrow.");
  await expect(dialog.getByRole("listitem")).toHaveText(timeline);
  await shot("drawer");
  await page.keyboard.press("Escape");
  await expect(second).toBeFocused();
  await expect(page.getByRole("searchbox")).toHaveValue("254-555");
  await second.click();
  await expect(dialog).toContainText("Booked for tomorrow.");
  await page.goBack();
  await expect(dialog).toHaveCount(0);
  await expect(second).toBeFocused();
  expect(reads).toBe(2);
  expect(media).toEqual([]);
  await page.goto(path + "&person=text%3A999");
  await expect(page.getByText("Conversation unavailable.")).toBeVisible();
});
