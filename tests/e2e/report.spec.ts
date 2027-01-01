import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

async function fixture(extra = 0) {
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

  if (extra)
    await db
      .from("callsling_api_rows")
      .insert(
        Array.from({ length: extra }, (_, i) => {
          const callsling_id = String(100 + i);
          const payload = {
            text_id: callsling_id,
            company_id: "17",
            text_type: "inbound",
            text_body: "I need an AC repair. Reference JOB" + callsling_id,
            sender_phone_number: String(2543330100 + i),
          };
          return {
            kind: "text",
            feed: "history",
            callsling_id,
            payload,
            body: JSON.stringify(payload),
            read_at: "2026-12-14T10:00:00Z",
          };
        }),
      )
      .throwOnError();
  return { id, user };
}
test("I generate a full report from a filtered Overview and review its evidence", async ({
  page,
  shot,
}) => {
  const { id, user } = await fixture();
  await page.goto("/clients/" + id + "/overview?month=2026-12&compare=false");
  await signIn(page, user);
  const tab = page.context().waitForEvent("page");
  await page.getByRole("link", { name: "Generate report" }).click();
  const report = await tab;
  await expect(report.getByRole("heading", { name: "Client report" })).toBeVisible();
  await expect(report.getByText(/Previous period/)).toBeVisible();
  await expect(report.locator("article")).toHaveCount(4);
  await expect(report.getByRole("navigation", { name: "Main" })).toHaveCount(0);
  await expect(report.getByRole("heading", { name: "Inquiry sources" })).toBeVisible();
  await expect(
    report.getByRole("heading", { name: "2 inquiries from 4 active contacts" }),
  ).toBeVisible();
  await shot("report", report);
  await report.getByRole("link", { name: /^Inquiry ·/ }).click();
  await expect(report.locator("article")).toHaveCount(2);
  await report.locator("article a").filter({ hasText: /5800/ }).click();
  await expect(report.getByText("I need an AC repair", { exact: true }).last()).toBeVisible();
  await expect(report.getByRole("link", { name: /^Inquiry ·/ })).toHaveAttribute(
    "data-selected",
    "true",
  );
  await expect(report.getByText(/1 contact · 1 inquiry/)).toBeVisible();
  await shot("evidence", report);
  await expect(page).toHaveURL(/compare=false/);
  await report.close();
});
test("I save a full-period inquiry brief from the interactive report", async ({ page, shot }) => {
  const { id, user } = await fixture(26);
  await page.goto("/clients/" + id + "/leads?month=2026-12&report=true&category=Spam");
  await signIn(page, user);
  await expect(page.getByRole("heading", { name: "Client report" })).toBeVisible();
  await shot("spam");
  await page.evaluate(() => {
    window.print = () => {
      const brief = document.getElementById("inquiry-brief");
      if (brief) document.body.dataset["preview"] = brief.outerHTML;
    };
  });
  await page.getByRole("button", { name: "Print or Save PDF" }).click();
  await expect(page.locator("body")).toHaveAttribute("data-preview", /Inquiry brief/);
  await expect(page.locator("#inquiry-brief")).toHaveCount(0);
  await expect(page).toHaveURL(/category=Spam/);
  await page.evaluate(() =>
    document.body.insertAdjacentHTML("beforeend", document.body.dataset["preview"] ?? ""),
  );

  const brief = page.locator("#inquiry-brief");
  await expect(brief.locator("article")).toHaveCount(28);
  await expect(brief).not.toContainText("We offer SEO services");
  for (let i = 100; i < 126; i++)
    await expect(brief.locator("article").filter({ hasText: "JOB" + i })).toHaveCount(1);
  const pdf = await page.pdf({ format: "A4", path: test.info().outputPath("brief.pdf") });
  expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
});
