// #187: a Client's Facts on its config page, each None yet, None with a reason, or a value
// Suggested or Confirmed with its source, proof link, who entered it and who confirmed it. The
// fake backend sets the status and logs each write as the database's triggers do
// (supabase/migrations/*_client_facts.sql). The values are made up, never a real EIN or address.
// Screenshots go to .scratch/leads-dashboard/screens/187/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, signedInWith, type FakeFact } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(187);

// The fake backend stamps each change at noon Central on 4 Nov (E2E_CHANGED_AT).
test.use({ timezoneId: "America/Chicago" });

const facts = (page: Page) => page.getByRole("region", { name: "Facts" });
const fact = (page: Page, label: string) =>
  facts(page).getByRole("group", { name: label, exact: true });
const entries = (page: Page) => page.getByRole("region", { name: "History" }).getByRole("listitem");

async function saveValue(
  page: Page,
  label: string,
  { value, source = "", proof = "" }: { value: string; source?: string; proof?: string },
) {
  const line = fact(page, label);
  await line.getByRole("button", { name: new RegExp(`^(Add|Change) ${label}$`) }).click();
  await line.getByRole("radio", { name: "A value" }).check();
  if (label === "Business type")
    await line.getByRole("combobox", { name: label, exact: true }).selectOption(value);
  else await line.getByLabel(label, { exact: true }).fill(value);
  await line.getByLabel("Source").fill(source);
  await line.getByLabel("Proof link").fill(proof);
  await line.getByRole("button", { name: "Save" }).click();
  await expect(line.getByRole("button", { name: `Change ${label}` })).toBeVisible();
}

test("a value saves as Suggested with its source and proof, is Confirmed by someone named, and is Suggested again once changed", async ({
  page,
}) => {
  const backend = await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  for (const label of [
    "Legal business name",
    "Public business name",
    "Business type",
    "EIN",
    "Street address",
  ])
    await expect(fact(page, label)).toContainText("None yet");
  await shot(page, "1-none-yet", facts(page));

  const legal = fact(page, "Legal business name");
  await saveValue(page, "Legal business name", {
    value: "Example Roofing and Gutters LLC",
    source: "Texas Comptroller",
    proof: "https://comptroller.example/entity/1",
  });
  await expect(legal).toContainText("Example Roofing and Gutters LLC");
  await expect(legal).toContainText("Suggested");
  await expect(legal).toContainText("Source: Texas Comptroller");
  await expect(legal).toContainText("Entered by stefan@example.com, 4 Nov 2026");
  // The proof opens in a new tab, at the link as typed.
  const proof = legal.getByRole("link", { name: "Proof" });
  await expect(proof).toHaveAttribute("href", "https://comptroller.example/entity/1");
  await expect(proof).toHaveAttribute("target", "_blank");
  await shot(page, "2-suggested", facts(page));

  // Confirmed only with who confirmed it.
  await legal.getByRole("button", { name: "Mark Legal business name Confirmed" }).click();
  await legal.getByRole("button", { name: "Confirm" }).click();
  await expect(legal.getByRole("alert")).toHaveText(
    "Say who confirmed it, such as Michael or the Client.",
  );
  await legal.getByLabel("Who confirmed the Legal business name?").fill("Michael");
  await legal.getByRole("button", { name: "Confirm" }).click();
  await expect(legal).toContainText("Confirmed by Michael, 4 Nov 2026");
  await expect(legal.getByText("Confirmed", { exact: true })).toBeVisible();
  await expect(legal.getByRole("button", { name: /Confirmed$/ })).toHaveCount(0);
  await shot(page, "3-confirmed", facts(page));

  // A new value isn't passed off as confirmed.
  await saveValue(page, "Legal business name", {
    value: "Example Roofing & Gutters LLC",
    source: "Texas Comptroller",
    proof: "https://comptroller.example/entity/1",
  });
  await expect(legal).toContainText("Suggested");
  await expect(legal).not.toContainText("Confirmed by");

  await expect(entries(page)).toHaveText([
    /Legal business name status changed from Confirmed by Michael to Suggested.*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Legal business name changed from Example Roofing and Gutters LLC to Example Roofing & Gutters LLC.*stefan@example\.com/,
    /Legal business name status changed from Suggested to Confirmed by Michael.*stefan@example\.com/,
    /Legal business name proof link set to https:\/\/comptroller\.example\/entity\/1.*stefan@example\.com/,
    /Legal business name source set to Texas Comptroller.*stefan@example\.com/,
    /Legal business name status set to Suggested.*stefan@example\.com/,
    /Legal business name added: Example Roofing and Gutters LLC.*stefan@example\.com.*4 Nov 2026, 12:00/,
  ]);
  await shot(page, "4-history", page.getByRole("region", { name: "History" }));

  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method, w.body]))
    .toEqual([
      [
        "client_facts",
        "POST",
        {
          client_id: CLIENT_IDS.flyingCow,
          key: "legal_business_name",
          value: "Example Roofing and Gutters LLC",
          source: "Texas Comptroller",
          proof_url: "https://comptroller.example/entity/1",
          none_reason: null,
        },
      ],
      ["client_facts", "PATCH", { status: "confirmed", confirmed_by: "Michael" }],
      [
        "client_facts",
        "PATCH",
        {
          value: "Example Roofing & Gutters LLC",
          source: "Texas Comptroller",
          proof_url: "https://comptroller.example/entity/1",
          none_reason: null,
        },
      ],
    ]);

  // Saved, not just shown.
  await page.reload();
  await expect(legal).toContainText("Example Roofing & Gutters LLC");
  await expect(legal).toContainText("Suggested");
});

test("None needs a reason, and a Fact removed is None yet again, each in History", async ({
  page,
}) => {
  await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const ein = fact(page, "EIN");
  await ein.getByRole("button", { name: "Add EIN" }).click();
  await ein.getByRole("radio", { name: "None" }).check();
  await ein.getByRole("button", { name: "Save" }).click();
  await expect(ein.getByRole("alert")).toHaveText(
    'Say why it\'s None, such as "site run by another vendor".',
  );
  await ein.getByLabel("Why it's None").fill("Sole proprietor, no EIN");
  await ein.getByRole("button", { name: "Save" }).click();
  await expect(ein).toContainText("None · Sole proprietor, no EIN");
  await expect(ein).not.toContainText("None yet");
  await shot(page, "5-none", facts(page));

  await ein.getByRole("button", { name: "Remove EIN" }).click();
  await expect(ein).toContainText("None yet");
  await expect(entries(page)).toHaveText([
    /EIN removed: None: Sole proprietor, no EIN.*stefan@example\.com/,
    /EIN added: None: Sole proprietor, no EIN.*stefan@example\.com/,
  ]);
});

test("an EIN is kept as on the EIN letter, a business type is picked, and a bad proof link is refused", async ({
  page,
}) => {
  await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  await saveValue(page, "EIN", { value: "123456789", source: "EIN letter" });
  await expect(fact(page, "EIN")).toContainText("12-3456789");
  await saveValue(page, "Business type", { value: "Limited Liability Corporation" });
  await expect(fact(page, "Business type")).toContainText("Limited Liability Corporation");

  const address = fact(page, "Street address");
  await address.getByRole("button", { name: "Add Street address" }).click();
  await address.getByLabel("Street address", { exact: true }).fill("100 Example St, Dallas, TX");
  await address.getByLabel("Proof link").fill("the EIN letter");
  await address.getByRole("button", { name: "Save" }).click();
  await expect(address.getByRole("alert")).toHaveText(
    "A proof link is a web address starting with https://.",
  );
  await address.getByRole("button", { name: "Cancel" }).click();
  await expect(address).toContainText("None yet");
});

test("the business names leave the app's own name for the Client as it is", async ({ page }) => {
  const backend = await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  await saveValue(page, "Legal business name", { value: "Example Roofing and Gutters LLC" });
  await saveValue(page, "Public business name", { value: "Example Roofing" });

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Flying Cow Roofing");
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Flying Cow Roofing");
  await expect(fact(page, "Public business name")).toContainText("Example Roofing");
  await expect
    .poll(() => backend.writes.map((w) => w.table))
    .toEqual(["client_facts", "client_facts"]);
});

test("a Fact already Confirmed shows who confirmed it and when, and offers no second confirmation", async ({
  page,
}) => {
  const confirmed: FakeFact = {
    id: "00000000-0000-4000-8000-000000000187",
    client_id: CLIENT_IDS.flyingCow,
    key: "public_business_name",
    value: "Example Roofing",
    none_reason: null,
    status: "confirmed",
    source: "Client site",
    proof_url: null,
    confirmed_by: "The Client",
    confirmed_at: "2026-11-03T18:00:00Z",
    entered_by: null,
    entered_at: "2026-11-02T18:00:00Z",
  };
  await signedInWith(page, [], { client_facts: [confirmed] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const line = fact(page, "Public business name");
  await expect(line).toContainText("Example Roofing");
  await expect(line).toContainText("Source: Client site");
  await expect(line).toContainText("Entered by someone outside the app, 2 Nov 2026");
  await expect(line).toContainText("Confirmed by The Client, 3 Nov 2026");
  await expect(line.getByRole("link", { name: "Proof" })).toHaveCount(0);
  await expect(line.getByRole("button", { name: /Confirmed$/ })).toHaveCount(0);
});

// PR #204, F1: a confirmation is of the value seen. Changed by someone else while the form is
// open, nothing is confirmed, the page says so, and it shows the new value, still Suggested.
test("a value changed while it is being confirmed isn't confirmed", async ({ page }) => {
  const seen: FakeFact = {
    id: "00000000-0000-4000-8000-000000000204",
    client_id: CLIENT_IDS.flyingCow,
    key: "ein",
    value: "12-3456789",
    none_reason: null,
    status: "suggested",
    source: "IRS letter",
    proof_url: null,
    confirmed_by: null,
    confirmed_at: null,
    entered_by: null,
    entered_at: "2026-11-02T18:00:00Z",
  };
  const backend = await signedInWith(page, [], { client_facts: [{ ...seen }] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);

  const line = fact(page, "EIN");
  await line.getByRole("button", { name: "Mark EIN Confirmed" }).click();
  await line.getByLabel("Who confirmed the EIN?").fill("Michael");
  backend.tables.client_facts[0] = {
    ...seen,
    value: "98-7654321",
    entered_by: "michael@example.com",
    entered_at: "2026-11-03T18:00:00Z",
  };
  await line.getByRole("button", { name: "Confirm" }).click();

  await expect(line).toContainText("This Fact was changed meanwhile, so nothing was saved.");
  await expect(line).toContainText("98-7654321");
  await expect(line).toContainText("Suggested");
  await expect
    .poll(() => backend.tables.client_facts.map((f) => [f.status, f.confirmed_by]))
    .toEqual([["suggested", null]]);
});
