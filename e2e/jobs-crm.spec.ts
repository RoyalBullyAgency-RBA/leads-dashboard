// #118: a Client's Jobs CRM on its config page, and a key for it that is set but never shown
// again, only when and by whom. The fake backend keeps the key where the browser can't read it, as
// the database does (supabase/migrations/*_jobs_crm.sql), and logs each change as its triggers do.
// The keys are made up. Screenshots go to .scratch/leads-dashboard/screens/118/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, signedInWith } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(118);

// The fake backend stamps each change at noon Central on 4 Nov (E2E_CHANGED_AT).
test.use({ timezoneId: "America/Chicago" });

const jobsCrm = (page: Page) => page.getByRole("region", { name: "Jobs CRM" });
const entries = (page: Page) => page.getByRole("region", { name: "History" }).getByRole("listitem");

test("editing the Jobs CRM, how Jobs come in and our access saves, and each shows in History", async ({
  page,
}) => {
  const backend = await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const field = jobsCrm(page);
  const crm = field.getByLabel("Which Jobs CRM");
  const intake = field.getByLabel("How Jobs come in");
  const access = field.getByLabel("Our access");
  await expect(crm).toHaveValue("");
  await expect(crm).toHaveAttribute("placeholder", "unknown");
  await expect(intake).toHaveValue("unknown");
  await expect(access).toHaveValue("none");
  await shot(page, "1-unknown", field);

  await crm.fill("  AccuLynx ");
  await intake.selectOption("API");
  await access.selectOption("asked");
  await field.getByRole("button", { name: "Save the Jobs CRM" }).click();

  await expect(entries(page)).toHaveText([
    /Our access to the Jobs CRM changed from none to asked.*stefan@example\.com.*4 Nov 2026, 12:00/,
    /How Jobs come in changed from unknown to API.*stefan@example\.com/,
    /Jobs CRM set to AccuLynx.*stefan@example\.com/,
  ]);
  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method, w.body]))
    .toEqual([
      ["clients", "PATCH", { jobs_crm: "AccuLynx", jobs_intake: "API", jobs_access: "asked" }],
    ]);
  await shot(page, "2-saved", field);

  // Saved, not just shown; an empty box is "unknown" again.
  await page.reload();
  await expect(jobsCrm(page).getByLabel("Which Jobs CRM")).toHaveValue("AccuLynx");
  await expect(jobsCrm(page).getByLabel("How Jobs come in")).toHaveValue("API");
  await expect(jobsCrm(page).getByLabel("Our access")).toHaveValue("asked");
  await jobsCrm(page).getByLabel("Which Jobs CRM").fill("");
  await jobsCrm(page).getByRole("button", { name: "Save the Jobs CRM" }).click();
  await expect(entries(page).first()).toContainText("Jobs CRM cleared, was AccuLynx");
  await expect
    .poll(() => backend.writes.at(-1)?.body)
    .toEqual({ jobs_crm: null, jobs_intake: "API", jobs_access: "asked" });
});

test("a key, once set, shows only when and by whom; it can be replaced and removed", async ({
  page,
}) => {
  const backend = await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const field = jobsCrm(page);
  const key = field.getByLabel("Jobs CRM key");
  await expect(field).toContainText("No key set");
  await expect(key).toHaveAttribute("type", "password");

  await key.fill("sk-first-0001");
  await field.getByRole("button", { name: "Set key" }).click();
  await expect(field).toContainText("Key set on 4 Nov 2026 by stefan@example.com");
  await expect(key).toHaveValue("");
  await expect(entries(page)).toHaveText([/^Jobs CRM key set.*stefan@example\.com/]);
  await shot(page, "3-key-set", field);

  await key.fill("sk-second-0002");
  await field.getByRole("button", { name: "Replace key" }).click();
  await expect(entries(page)).toHaveText([/^Jobs CRM key set/, /^Jobs CRM key set/]);
  await expect(key).toHaveValue("");

  // Neither key is anywhere on the page, nor came back from the backend.
  await page.reload();
  await expect(jobsCrm(page)).toContainText("Key set on 4 Nov 2026 by stefan@example.com");
  await expect(page.locator("body")).not.toContainText("sk-");
  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.body]))
    .toEqual([
      ["rpc/set_jobs_crm_key", { client: CLIENT_IDS.flyingCow, jobs_crm_key: "sk-first-0001" }],
      ["rpc/set_jobs_crm_key", { client: CLIENT_IDS.flyingCow, jobs_crm_key: "sk-second-0002" }],
    ]);
  await expect.poll(() => JSON.stringify(backend.tables.config_changes)).not.toContain("sk-");

  await jobsCrm(page).getByRole("button", { name: "Remove key" }).click();
  await expect(jobsCrm(page)).toContainText("No key set");
  await expect(jobsCrm(page).getByRole("button", { name: "Remove key" })).toHaveCount(0);
  await expect(entries(page).first()).toContainText("Jobs CRM key removed");
  await expect.poll(() => backend.tables.jobs_crm_keys.map((k) => k.client_id)).toEqual([]);
  await shot(page, "4-key-removed", jobsCrm(page));
});

test("a key set outside the app says so, and an empty key isn't sent", async ({ page }) => {
  const backend = await signedInWith(page, [], {
    jobs_crm_keys: [
      {
        client_id: CLIENT_IDS.trake,
        key: "sk-outside-0003",
        set_at: "2026-11-01T15:00:00Z",
        set_by: null,
      },
    ],
  });
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);

  const field = jobsCrm(page);
  await expect(field).toContainText("Key set on 1 Nov 2026 outside the app");
  await expect(page.locator("body")).not.toContainText("sk-outside");

  await field.getByLabel("Jobs CRM key").fill("   ");
  await field.getByRole("button", { name: "Replace key" }).click();
  await expect(field).toContainText("Type the Jobs CRM key.");
  // A Save of the Jobs CRM after it answers once its write has, so a key sent first would show.
  await field.getByLabel("Which Jobs CRM").fill("Jobber");
  await field.getByRole("button", { name: "Save the Jobs CRM" }).click();
  await expect(entries(page).first()).toContainText("Jobs CRM set to Jobber");
  await expect.poll(() => backend.writes.map((w) => w.table)).toEqual(["clients"]);
});

// The fake backend refuses what the database refuses: the keys table, read or written straight.
test("the keys can't be read or written from the browser", async ({ page }) => {
  const backend = await signedInWith(page, [], {
    jobs_crm_keys: [
      {
        client_id: CLIENT_IDS.trake,
        key: "sk-held-0004",
        set_at: "2026-11-01T15:00:00Z",
        set_by: null,
      },
    ],
  });
  await page.goto(`/clients/${CLIENT_IDS.trake}/config`);
  const answers = await page.evaluate(async (rest) => {
    const read = await fetch(`${rest}jobs_crm_keys?select=*`);
    const write = await fetch(`${rest}jobs_crm_keys`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_id: "x", key: "sk-new" }),
    });
    return [read.status, await read.text(), write.status];
  }, "https://qvlbxkbnzshkpoogcdil.supabase.co/rest/v1/");
  expect(answers[0]).toBe(403);
  expect(answers[1]).not.toContain("sk-held");
  expect(answers[2]).toBe(403);
  await expect.poll(() => backend.writes).toEqual([]);
});
