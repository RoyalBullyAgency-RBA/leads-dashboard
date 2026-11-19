// #228: a Client's Jobs page, which prints as the report (#224, stories 18-28). It lays out what
// the Reconciliation module returns (src/lib/reconciliation.ts): the headline by status with still
// owed, the matched Jobs with their reasons and flags, the Client's own Jobs and their total, and
// the Leads with no Job yet, filtered by the Job's created date and a Source kept in the address.
// Every Job and caller is made up. Screenshots go to .scratch/leads-dashboard/screens/228/.
import { expect, test, type Page } from "@playwright/test";
import {
  CLIENT_IDS,
  FLYING_COW_CALLSLING,
  fakeCall,
  fakeDelivery,
  seededClients,
  signedInWith,
  type FakeJob,
  type FakeNumber,
} from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(228);

let nextId = 1;
// A made-up Flying Cow call from `caller` at `at`, to tracking number 11 or 12.
function call(caller: string, at: string, number = 11) {
  const id = nextId++;
  const payload = fakeCall(id, ...FLYING_COW_CALLSLING, {
    caller_phone_number: caller,
    tracking_phone_number: `+155501008${number}`,
    tracking_number_id: 70000 + number,
  });
  const timestamp = Math.round(Date.parse(at) / 1000);
  return fakeDelivery(`d${id}`, { ...payload, timestamp }, at);
}

// A made-up Housecall Pro job for Flying Cow, as its API gives one.
function job(
  id: string,
  {
    created,
    status,
    total,
    owed = 0,
    customer,
  }: {
    created: string;
    status: string;
    total: number;
    owed?: number;
    customer: Record<string, unknown>;
  },
): FakeJob {
  const payload = {
    id,
    created_at: created,
    work_status: status,
    total_amount: total,
    outstanding_balance: owed,
    customer,
    address: {},
    schedule: {},
  };
  return {
    id: `row-${id}`,
    client_id: CLIENT_IDS.flyingCow,
    jobs_crm: "Housecall Pro",
    crm_job_id: id,
    source: "file",
    source_name: "test copy",
    read_at: "2026-10-19T12:00:00Z",
    stored_at: "2026-10-19T12:00:00Z",
    body: JSON.stringify(payload),
    payload,
  };
}

const A = "+15550100401";
const B = "+15550100402";
const C = "+15550100403";
const D = "+15550100404";
const E = "+15550100405";

// A, B and E called the labelled number; D the other one, labelled Google Ads. C called and has no
// Job. Every call is older than the Leads view's 30 days, so the page takes every Lead.
const deliveries = [
  call(A, "2026-08-05T15:00:00Z"),
  call(B, "2026-08-06T15:00:00Z"),
  call(C, "2026-08-07T15:00:00Z"),
  call(D, "2026-08-08T15:00:00Z", 12),
  call(E, "2026-08-10T15:00:00Z"),
];

const labels: FakeNumber[] = [
  { tracking_number_id: "70011", phone_number: "+15550100811", source: "Google Business Profile" },
  { tracking_number_id: "70012", phone_number: "+15550100812", source: "Google Ads" },
];

const jobs: FakeJob[] = [
  // A's, completed, with some still owed.
  job("job_a", {
    created: "2026-08-07T15:00:00Z",
    status: "complete rated",
    total: 120_000,
    owed: 20_000,
    customer: {
      id: "cus_a",
      first_name: "Avery",
      last_name: "Sample",
      mobile_number: "5550100401",
    },
  }),
  // B's and D's: one Job, two Leads.
  job("job_bd", {
    created: "2026-08-12T15:00:00Z",
    status: "scheduled",
    total: 50_000,
    owed: 50_000,
    customer: {
      id: "cus_bd",
      first_name: "Blake",
      last_name: "Sample",
      mobile_number: "555-010-0402",
      home_number: "(555) 010-0404",
    },
  }),
  // E's: created before E first called, by a customer who already had a Job.
  job("job_e", {
    created: "2026-08-09T15:00:00Z",
    status: "in progress",
    total: 30_000,
    customer: { id: "cus_e", first_name: "Emery", last_name: "Sample", work_number: "5550100405" },
  }),
  job("job_e0", {
    created: "2026-07-01T15:00:00Z",
    status: "complete unrated",
    total: 10_000,
    customer: { id: "cus_e", first_name: "Emery", last_name: "Sample", work_number: "5550100405" },
  }),
  // The Client's own: no Lead's number.
  job("job_own", {
    created: "2026-08-15T15:00:00Z",
    status: "complete rated",
    total: 45_000,
    owed: 5_000,
    customer: { id: "cus_o", first_name: "Owen", last_name: "Sample", mobile_number: "5550100999" },
  }),
  job("job_own2", {
    created: "2026-08-16T15:00:00Z",
    status: "pro canceled",
    total: 0,
    customer: { id: "cus_p", company: "Sample Holdings", mobile_number: "5550100998" },
  }),
];

const withJobsCrm = seededClients().map((c) =>
  c.id === CLIENT_IDS.flyingCow ? { ...c, jobs_crm: "Housecall Pro" } : c,
);

const headline = (page: Page) => page.getByRole("region", { name: "Jobs from our Leads" });
const matched = (page: Page) =>
  page.getByRole("region", { name: "Matched Jobs" }).getByRole("listitem");
const own = (page: Page) => page.getByRole("region", { name: "The Client's own Jobs" });
const noJob = (page: Page) => page.getByRole("region", { name: "Leads with no Job yet" });
const sideLink = (page: Page) => page.getByRole("navigation").getByRole("link", { name: "Jobs" });

async function open(page: Page, search = "") {
  await signedInWith(page, deliveries, {
    clients: withJobsCrm,
    callsling_numbers: labels,
    jobs,
  });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/jobs${search}`);
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
}

test("a Client's Jobs page: the headline by status, each matched Job's reason, its own and no-Job Leads", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1400 });
  await open(page);

  // The headline: the matched Jobs by status, as the CRM words them, with still owed on its own.
  await expect(headline(page)).toContainText("4 Jobs$2,100.00");
  await expect(headline(page).getByRole("row")).toHaveText([
    /^Completed, rated1\$1,200\.00$/,
    /^Completed, unrated1\$100\.00$/,
    /^In progress1\$300\.00$/,
    /^Scheduled1\$500\.00$/,
  ]);
  await expect(headline(page).getByText("Still owed")).toBeVisible();
  await expect(headline(page)).toContainText("Still owed$700.00");

  // Each matched Job once, the newest created first, with its Leads, reason and flags.
  await expect(matched(page)).toHaveCount(4);
  const bd = matched(page).nth(0);
  await expect(bd).toContainText("Blake Sample");
  await expect(bd).toContainText("Scheduled");
  await expect(bd).toContainText("matches 2 Leads");
  await expect(bd.getByRole("link")).toHaveText(["(555) 010-0402", "(555) 010-0404"]);
  await expect(bd).toContainText(
    "Mobile phone (555) 010-0402 first called Aug 6 on (555) 010-0811; Home phone (555) 010-0404 first called Aug 8 on (555) 010-0812",
  );
  const e = matched(page).nth(1);
  await expect(e).toContainText("Emery Sample");
  await expect(e).toContainText("Created before their first Message");
  await expect(e).toContainText("Already a customer");
  const a = matched(page).nth(2);
  await expect(a).toContainText("Avery Sample");
  await expect(a).toContainText("Completed, rated");
  await expect(a).toContainText("$1,200.00");
  await expect(a).toContainText("$200.00 still owed");
  await expect(a).not.toContainText("matches");
  await expect(a).not.toContainText("Created before");
  await expect(a).not.toContainText("Already a customer");
  await shot(page, "1-headline-and-matched");

  // The Client's own Jobs, with their total, and the Leads no Job matched.
  await expect(own(page)).toContainText("2 Jobs$450.00");
  await expect(own(page).getByRole("listitem")).toHaveText([
    /Sample Holdings.*Canceled by pro.*\$0\.00/,
    /Owen Sample.*Completed, rated.*\$450\.00/,
  ]);
  await expect(noJob(page).getByRole("listitem")).toHaveCount(1);
  await expect(noJob(page)).toContainText("(555) 010-0403");
  await shot(page, "2-own-and-no-job", noJob(page));

  // A Lead opens its thread in the Leads view.
  await a.getByRole("link", { name: "(555) 010-0401" }).click();
  await expect(page).toHaveURL(
    new RegExp(`/clients/${CLIENT_IDS.flyingCow}\\?lead=%2B15550100401$`),
  );
});

test("the date range and Source are kept in the address, and the page opens on every Job", async ({
  page,
}) => {
  await open(page);
  await expect(page.getByText("Every Job, from every Source")).toBeVisible();

  await page.getByLabel("Created from").fill("2026-08-07");
  await expect(page).toHaveURL(/\?from=2026-08-07$/);
  await page.getByLabel("Created to").fill("2026-08-09");
  await expect(page).toHaveURL(/\?from=2026-08-07&to=2026-08-09$/);
  await expect(matched(page)).toHaveCount(2);
  await expect(headline(page)).toContainText("2 Jobs$1,500.00");
  await expect(own(page)).toContainText("0 Jobs$0.00");
  await expect(
    page.getByText("Jobs created Aug 7, 2026 to Aug 9, 2026, from every Source"),
  ).toBeVisible();

  await page.getByLabel("Source").selectOption("Google Ads");
  await expect(page).toHaveURL(/source=Google\+Ads/);
  await page.getByLabel("Created from").fill("");
  await page.getByLabel("Created to").fill("");
  await expect(page).toHaveURL(/\?source=Google\+Ads$/);
  await expect(matched(page)).toHaveCount(1);
  await expect(matched(page).first()).toContainText("Blake Sample");
  await expect(own(page)).toContainText("A Source's Jobs are only its Leads'");

  // Opened from its address, the page shows the same.
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/jobs?source=Google+Ads&from=2026-08-01`);
  await expect(page.getByLabel("Source")).toHaveValue("Google Ads");
  await expect(page.getByLabel("Created from")).toHaveValue("2026-08-01");
  await expect(matched(page)).toHaveCount(1);
});

test("a date in the address that isn't a calendar day leaves the range open", async ({ page }) => {
  // Each is shaped YYYY-MM-DD but names no day: the page opens as with no range, not the error
  // screen (review 1 of #246, F1).
  for (const search of ["?from=2026-08-32", "?to=2026-02-30", "?from=2026-13-01&to=2026-00-10"]) {
    await open(page, search);
    await expect(page.getByText("Every Job, from every Source")).toBeVisible();
    await expect(matched(page)).toHaveCount(4);
    await expect(page.getByLabel("Created from")).toHaveValue("");
    await expect(page.getByLabel("Created to")).toHaveValue("");
  }
  // A real day beside a non-day keeps the real one.
  await open(page, "?from=2026-08-07&to=2026-02-30");
  await expect(page.getByText("Jobs created from Aug 7, 2026, from every Source")).toBeVisible();
});

test("with a Source chosen, the no-Job list speaks for that Source, not the whole Client", async ({
  page,
}) => {
  // Every Google Ads Lead has a Job, but a Google Business Profile Lead has none (review 1 of
  // #246, F2).
  await open(page, "?source=Google+Ads");
  await expect(noJob(page)).toContainText("Leads from Google Ads");
  await expect(noJob(page)).toContainText("No Lead from Google Ads is without a Job.");
  await expect(noJob(page)).not.toContainText("Every Lead");

  await open(page);
  await expect(noJob(page)).toContainText("Every Lead the Client has");
  await expect(noJob(page).getByRole("listitem")).toHaveCount(1);
});

test("the print layout is the report: headline, matched Jobs with reasons, own total, filters", async ({
  page,
}) => {
  await open(page, "?from=2026-07-01");
  await page.emulateMedia({ media: "print" });

  await expect(page.getByRole("navigation")).toBeHidden();
  await expect(page.getByLabel("Created from")).toBeHidden();
  await expect(page.getByText("Jobs created from Jul 1, 2026, from every Source")).toBeVisible();
  await expect(headline(page)).toContainText("Still owed$700.00");
  await expect(matched(page)).toHaveCount(4);
  await expect(matched(page).nth(2)).toContainText(
    "Mobile phone (555) 010-0401 first called Aug 5 on (555) 010-0811",
  );
  await expect(own(page)).toContainText("2 Jobs$450.00");
  await expect(own(page).getByRole("listitem").first()).toBeHidden();
  await expect(noJob(page)).toBeHidden();
  await page.setViewportSize({ width: 900, height: 2000 });
  await shot(page, "3-print");
});

test("the Jobs link shows on a Client's page only when the Client has Jobs", async ({ page }) => {
  await signedInWith(page, deliveries, { clients: withJobsCrm, callsling_numbers: labels, jobs });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}`);
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
  await expect(sideLink(page)).toBeVisible();
  await sideLink(page).click();
  await expect(page).toHaveURL(new RegExp(`/clients/${CLIENT_IDS.flyingCow}/jobs$`));

  await page.goto(`/clients/${CLIENT_IDS.anderson}`);
  await expect(page.locator("h1")).toHaveText("Anderson Plumbing");
  await expect(page.getByRole("navigation").getByRole("link", { name: "Messages" })).toBeVisible();
  await expect(sideLink(page)).toHaveCount(0);
});
