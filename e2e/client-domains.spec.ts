// #111: a Client's domains on its config page: each one's role, who owns it, who controls its DNS
// and where its mail is hosted, catch-all for a Facade domain, its Client sites in the business
// details, and each change in History with who and when. The fake backend logs each write as the
// database's trigger does (supabase/migrations/*_client_domains.sql). Made-up names: real ones
// live only in the database. Screenshots go to .scratch/leads-dashboard/screens/111/.
import { expect, test, type Page } from "@playwright/test";
import { CLIENT_IDS, signedInWith, type FakeDomain } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(111);

// The fake backend stamps each change at noon Central on 4 Nov (E2E_CHANGED_AT).
test.use({ timezoneId: "America/Chicago" });

const domains = (page: Page) => page.getByRole("region", { name: "Domains" });
const business = (page: Page) => page.getByRole("region", { name: "Business details" });
const domain = (page: Page, name: string) => domains(page).getByRole("group", { name });
const entries = (page: Page) => page.getByRole("region", { name: "History" }).getByRole("listitem");

function nuSunnSite(): FakeDomain {
  return {
    id: "d0000000-0000-4000-8000-000000000001",
    client_id: CLIENT_IDS.nuSunn,
    name: "nusunn.example",
    role: "client_site",
    owner: null,
    owner_company: null,
    dns_control: null,
    dns_company: null,
    mail_host: null,
    mail_company: null,
  };
}

test("adding and changing a domain saves, and each change shows in History with who and when", async ({
  page,
}) => {
  const backend = await signedInWith(page, []);
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await expect(domains(page)).toContainText("None yet");
  await expect(business(page)).toContainText(/Client sites\s*None yet/);

  const add = domains(page).getByRole("form", { name: "Add a domain" });
  await add.getByLabel("Domain name").fill("https://FlyingCow.example/");
  await add.getByLabel("Role").selectOption({ label: "Client site" });
  await add.getByLabel("Who owns it").selectOption({ label: "Royal Bully" });
  await add.getByLabel("Who controls its DNS").selectOption({ label: "Another company" });
  await add.getByLabel("Company that controls its DNS").fill("Cloudflare");
  await add.getByRole("button", { name: "Add domain" }).click();

  const site = domain(page, "flyingcow.example");
  await expect(site).toContainText("Client site");
  await expect(site).toContainText("Owner: Royal Bully");
  await expect(site).toContainText("DNS: Cloudflare");
  await expect(site).toContainText("Mail: None yet");
  await expect(site).not.toContainText("catch-all");
  await expect(business(page)).toContainText("flyingcow.example");
  await expect(add.getByLabel("Domain name")).toHaveValue("");

  await site.getByRole("button", { name: "Change flyingcow.example" }).click();
  await site.getByLabel("Role").selectOption({ label: "Client site and Facade domain" });
  await site.getByLabel("Where its mail is hosted").selectOption({ label: "Royal Bully" });
  await site.getByRole("button", { name: "Save" }).click();
  await expect(site).toContainText("Client site and Facade domain");
  await expect(site).toContainText("catch-all on");
  await expect(site).toContainText("Mail: Royal Bully");

  await expect(entries(page)).toHaveText([
    /Domain mail host changed from flyingcow\.example \(none yet\) to flyingcow\.example \(Royal Bully\).*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Domain role changed from flyingcow\.example \(Client site\) to flyingcow\.example \(Client site and Facade domain\).*stefan@example\.com.*4 Nov 2026, 12:00/,
    /Domain added: flyingcow\.example \(Client site; owner: Royal Bully; DNS: Cloudflare; mail: none yet\).*stefan@example\.com.*4 Nov 2026, 12:00/,
  ]);
  await shot(page, "1-domains", domains(page));
  await shot(page, "2-history", page.getByRole("region", { name: "History" }));

  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method]))
    .toEqual([
      ["client_domains", "POST"],
      ["client_domains", "PATCH"],
    ]);
  // Saved, not just shown.
  await page.reload();
  await expect(domain(page, "flyingcow.example")).toContainText("catch-all on");
  await expect(entries(page)).toHaveCount(3);
});

test("a Facade domain shows catch-all on and isn't a Client site; a removed domain shows in History", async ({
  page,
}) => {
  await signedInWith(page, [], {
    client_domains: [
      { ...nuSunnSite(), name: "nusunnmail.example", role: "facade_domain" },
      { ...nuSunnSite(), id: "d0000000-0000-4000-8000-000000000002" },
    ],
  });
  await page.goto(`/clients/${CLIENT_IDS.nuSunn}/config`);
  await expect(domain(page, "nusunnmail.example")).toContainText("Facade domain");
  await expect(domain(page, "nusunnmail.example")).toContainText("catch-all on");
  await expect(domain(page, "nusunn.example")).not.toContainText("catch-all");
  await expect(business(page)).toContainText("nusunn.example");
  await expect(business(page)).not.toContainText("nusunnmail.example");
  await shot(page, "3-business-details", business(page));

  await domain(page, "nusunn.example")
    .getByRole("button", { name: "Remove nusunn.example" })
    .click();
  await expect(domain(page, "nusunn.example")).toHaveCount(0);
  await expect(business(page)).toContainText(/Client sites\s*None yet/);
  await expect(entries(page)).toHaveText([
    /Domain removed: nusunn\.example \(Client site; owner: none yet; DNS: none yet; mail: none yet\).*stefan@example\.com/,
  ]);
});

test("a domain name another Client already has is refused, naming that Client", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { client_domains: [nuSunnSite()] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  const add = domains(page).getByRole("form", { name: "Add a domain" });
  await add.getByLabel("Domain name").fill("NuSunn.example");
  await add.getByRole("button", { name: "Add domain" }).click();
  await expect(add).toContainText("nusunn.example is already Nu Sunn's domain.");
  await shot(page, "4-refused", domains(page));

  // A good one after it is saved and shows once its write has answered, so a write sent by the
  // refused one would have arrived first.
  await add.getByLabel("Domain name").fill("flyingcow.example");
  await add.getByRole("button", { name: "Add domain" }).click();
  await expect(domain(page, "flyingcow.example")).toBeVisible();
  await expect
    .poll(() => backend.writes.map((w) => [w.table, w.method, w.body]))
    .toEqual([["client_domains", "POST", expect.objectContaining({ name: "flyingcow.example" })]]);
});

// The fake backend refuses what the database refuses, so a test can't pass on a write the live
// database would turn down: a name another Client has, and a domain moved to another Client.
test("a taken name and a move to another Client are refused from the browser too", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { client_domains: [nuSunnSite()] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  const answers = await page.evaluate(
    async ({ rest, clientId, id }) => {
      const send = async (path: string, method: string, body: unknown) => {
        const response = await fetch(rest + path, {
          method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        return [response.status, ((await response.json()) as { message?: string }).message];
      };
      return [
        await send("client_domains", "POST", {
          client_id: clientId,
          name: "nusunn.example",
          role: "client_site",
        }),
        await send(`client_domains?id=eq.${id}`, "PATCH", { client_id: clientId }),
      ];
    },
    {
      rest: "https://qvlbxkbnzshkpoogcdil.supabase.co/rest/v1/",
      clientId: CLIENT_IDS.flyingCow,
      id: nuSunnSite().id,
    },
  );
  expect(answers).toEqual([
    [409, "nusunn.example is already Nu Sunn's domain."],
    [403, "permission denied for table client_domains"],
  ]);
  await expect.poll(() => backend.writes).toEqual([]);
});

// Review 1, F2: the database answers 1000 rows a request, so a Client whose domain comes after the
// first 1000 still sees it, in Domains and in its Client sites.
test("a Client's domain past the first 1000 stored still shows and can be changed", async ({
  page,
}) => {
  const many = Array.from({ length: 1000 }, (_, i) => ({
    ...nuSunnSite(),
    id: `d0000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    name: `nusunn${i}.example`,
  }));
  const last: FakeDomain = {
    ...nuSunnSite(),
    id: "f0000000-0000-4000-8000-000000000001",
    client_id: CLIENT_IDS.flyingCow,
    name: "flyingcow.example",
  };
  await signedInWith(page, [], { client_domains: [...many, last] });
  await page.goto(`/clients/${CLIENT_IDS.flyingCow}/config`);
  await expect(domain(page, "flyingcow.example")).toContainText("Client site");
  await expect(business(page)).toContainText("flyingcow.example");
  await expect(
    domain(page, "flyingcow.example").getByRole("button", { name: "Change flyingcow.example" }),
  ).toBeVisible();
});
