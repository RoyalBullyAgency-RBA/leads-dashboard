// #96: the Health page, in the agency view: one row per dependency with its latest result, and every
// change of a row's status under "Recent changes". Screenshots go to
// .scratch/leads-dashboard/screens/96/ for the ticket.
import { expect, test, type Page } from "@playwright/test";
import { signedInWith, type FakeHealth, type FakeHealthChange } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(96);

const result = (
  key: string,
  status: FakeHealth["status"],
  message: string,
  extra: Partial<FakeHealth> = {},
): FakeHealth => ({
  system: "callsling",
  key,
  status,
  checked_at: "2026-10-20T16:55:00Z",
  failing_since: null,
  message,
  retry_at: null,
  ...extra,
});

// What the database's own check records (#96), and a chain that failed at CallSling's allowlist.
const rows: FakeHealth[] = [
  result("server", "ok", "Our server's relay answered."),
  result("relay-secret", "ok", "The relay accepted the app."),
  result("allowlist", "failed", "CallSling answered 403: Your server IP is not authorized", {
    failing_since: "2026-10-20T14:15:00Z",
  }),
  result("api-key", "not-reached", "Not reached: CallSling's allowlist failed first"),
  result("rate-limit", "not-reached", "Not reached: CallSling's allowlist failed first"),
  result(
    "sync",
    "not-reached",
    "Not reached: CallSling's allowlist failed first. Last run 2026-10-20T16:45:00Z: CallSling answered 403: Your server IP is not authorized",
  ),
  result("webhook", "info", "Last delivery 2026-10-20T16:31:20Z."),
  result("refused-deliveries", "ok", "None refused."),
];

const row = (page: Page, label: string) =>
  page.getByRole("listitem").filter({ has: page.getByText(label, { exact: true }) });
const changeItems = (page: Page) =>
  page.getByRole("region", { name: "Recent changes" }).getByRole("listitem");

function change(id: number, minutesAgo: number, to: FakeHealth["status"]): FakeHealthChange {
  return {
    id,
    system: "callsling",
    key: "allowlist",
    from_status: to === "failed" ? "ok" : "failed",
    to_status: to,
    changed_at: new Date(Date.parse("2026-10-20T17:00:00Z") - minutesAgo * 60_000).toISOString(),
    message: `Change ${id}`,
  };
}

test("Health is in the agency menu, under System (#174)", async ({ page }) => {
  await signedInWith(page, [], { health: [...rows] });
  await page.goto("/clients");

  const links = page.getByRole("navigation").getByRole("link");
  // Clients and Unassigned carry their counts once loaded.
  await expect(links).toHaveText([
    /^Clients/,
    /^Unassigned/,
    "CallSling",
    "Global",
    "Staff",
    /^Health/,
  ]);
  await expect(page.getByRole("navigation").getByRole("group", { name: "System" })).toContainText(
    "Health",
  );
  await links.filter({ hasText: "Health" }).click();
  await expect(page.locator("h1")).toHaveText("Health");
});

test("each row shows its status, message, when it was checked, and since when it has failed", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1400 });
  await signedInWith(page, [], { health: [...rows] });
  await page.goto("/health");

  const section = page.getByRole("region", { name: "CallSling" });
  await expect(section.getByRole("listitem")).toHaveText([
    /^Our server/,
    /^Relay secret/,
    /^CallSling's allowlist/,
    /^API key/,
    /^Rate limit/,
    /^Recordings/,
    /^15-minute sync/,
    /^Webhook/,
    /^Refused deliveries/,
    /^Signature key/,
    /^Ring-to numbers/,
  ]);

  const allowlist = row(page, "CallSling's allowlist");
  await expect(allowlist.getByLabel("Failed")).toBeVisible();
  await expect(allowlist).toContainText("Your server IP is not authorized");
  await expect(allowlist).toContainText(/Checked 20 Oct, \d\d:55:00/);
  await expect(allowlist).toContainText(/Failing since 20 Oct, \d\d:15:00/);

  await expect(row(page, "Our server").getByLabel("OK")).toBeVisible();
  await expect(row(page, "Our server")).not.toContainText("Failing since");
  await expect(row(page, "API key").getByLabel("Not reached")).toBeVisible();
  await expect(row(page, "API key")).toContainText(
    "Not reached: CallSling's allowlist failed first",
  );
  // A message's times show in the browser's time zone, as every time on the page.
  await expect(row(page, "Webhook").getByLabel("Information")).toBeVisible();
  await expect(row(page, "Webhook")).toContainText(/Last delivery 20 Oct, \d\d:31:20\./);
  await expect(row(page, "15-minute sync")).toContainText(/Last run 20 Oct, \d\d:45:00: CallSling/);
  // Nothing has recorded these yet.
  await expect(row(page, "Recordings").getByLabel("Not checked yet")).toBeVisible();
  await expect(row(page, "Signature key")).toContainText("Not checked yet.");
  await shot(page, "1-health");
});

test("a rate-limit pause is amber, with when the sync retries", async ({ page }) => {
  await signedInWith(page, [], {
    health: [
      result("rate-limit", "warn", "CallSling's rate limit: Please try after 10 minutes.", {
        retry_at: "2026-10-20T17:05:00Z",
      }),
    ],
  });
  await page.goto("/health");

  const rateLimit = row(page, "Rate limit");
  await expect(rateLimit.getByLabel("Needs attention")).toBeVisible();
  await expect(rateLimit).toContainText(/Retries after 20 Oct, \d\d:05:00/);
});

// #113: the database's 5-minute check records the ring-to row from the ring-to numbers typed on
// the config pages (supabase/migrations/*_facade_phone_ring_to.sql); here, as it records them.
test("a ring-to number that differs from its Client's Own phone fails the ring-to row", async ({
  page,
}) => {
  await signedInWith(page, [], {
    health: [
      result(
        "ring-to",
        "failed",
        "1 of 2 set differs: Flying Cow Roofing's +15550100912 rings (214) 555-0199, not an Own phone.",
        { failing_since: "2026-10-20T16:55:00Z" },
      ),
    ],
  });
  await page.goto("/health");

  const ringTo = row(page, "Ring-to numbers");
  await expect(ringTo.getByLabel("Failed")).toBeVisible();
  await expect(ringTo).toContainText(
    "Flying Cow Roofing's +15550100912 rings (214) 555-0199, not an Own phone.",
  );
  await expect(
    page.getByRole("navigation").getByRole("link", { name: /^Health/ }),
  ).toHaveAccessibleName("Health 1 failing");
  await screenshots(113)(page, "4-health-failed", ringTo);
});

test("ring-to numbers all matching, or none set, show the ring-to row OK", async ({ page }) => {
  const backend = await signedInWith(page, [], {
    health: [result("ring-to", "ok", "2 set, each matching an Own phone of its Client.")],
  });
  await page.goto("/health");

  const ringTo = row(page, "Ring-to numbers");
  await expect(ringTo.getByLabel("OK")).toBeVisible();
  await expect(ringTo).toContainText("2 set, each matching an Own phone of its Client.");

  backend.tables.health[0] = result("ring-to", "ok", "No ring-to number is set yet.");
  await expect(ringTo).toContainText("No ring-to number is set yet.", { timeout: 15_000 });
  await expect(ringTo.getByLabel("OK")).toBeVisible();
});

test("a row recorded under a key the page doesn't know still shows", async ({ page }) => {
  await signedInWith(page, [], {
    health: [{ ...result("mail-pipe", "ok", "Mail arrives."), system: "facade-email" }],
  });
  await page.goto("/health");

  await expect(page.getByRole("region", { name: "facade-email" })).toContainText("Mail arrives.");
});

test("the page re-reads on its own, so a fix shows without reloading", async ({ page }) => {
  const backend = await signedInWith(page, [], { health: [...rows] });
  await page.goto("/health");
  const allowlist = row(page, "CallSling's allowlist");
  await expect(allowlist.getByLabel("Failed")).toBeVisible();

  backend.tables.health[2] = result("allowlist", "ok", "CallSling answered.");
  backend.tables.health_changes.push(change(1, 0, "ok"));

  await expect(allowlist.getByLabel("OK")).toBeVisible({ timeout: 15_000 });
  await expect(allowlist).not.toContainText("Failing since");
  await expect(changeItems(page)).toHaveCount(1, { timeout: 15_000 });
});

test("recent changes are listed newest first, 50 at a time", async ({ page }) => {
  // 60 changes of CallSling's allowlist, one a minute, oldest first in the table.
  const changes = Array.from({ length: 60 }, (_, i) =>
    change(i + 1, 60 - i, i % 2 ? "ok" : "failed"),
  );
  await signedInWith(page, [], { health: [...rows], health_changes: changes });
  await page.goto("/health");

  const items = changeItems(page);
  await expect(items).toHaveCount(50);
  await expect(items.first()).toContainText("CallSling · CallSling's allowlist");
  await expect(items.first()).toContainText("Failed → OK");
  await expect(items.first()).toContainText("Change 60");
  await expect(items.nth(1)).toContainText("OK → Failed");
  await expect(items.last()).toContainText("Change 11");
  await shot(page, "2-recent-changes", page.getByRole("region", { name: "Recent changes" }));

  await page.getByRole("button", { name: "Show more" }).click();
  await expect(items).toHaveCount(60);
  await expect(items.last()).toContainText("Change 1");
  await expect(page.getByRole("button", { name: "Show more" })).toHaveCount(0);
});

test("with nothing recorded yet, every row says so", async ({ page }) => {
  await signedInWith(page, []);
  await page.goto("/health");

  await expect(page.getByLabel("Not checked yet")).toHaveCount(11);
  await expect(page.getByText("No changes yet.")).toBeVisible();
});

// #97: a red mark in the menus while a row has failed. Screenshots go to
// .scratch/leads-dashboard/screens/97/.
const menuShot = screenshots(97);
const menu = (page: Page) => page.getByRole("navigation");
const FLYING_COW = "/clients/c0000000-0000-4000-8000-000000000004";

test("a failed row puts a red mark on Health in the agency menu, and it clears when it passes", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { health: [...rows] });
  await page.goto("/clients");

  const health = menu(page).getByRole("link", { name: /^Health/ });
  await expect(health).toHaveAccessibleName("Health 1 failing");
  await menuShot(page, "1-agency-menu", menu(page));

  backend.tables.health[2] = result("allowlist", "ok", "CallSling answered.");
  await expect(health).toHaveAccessibleName("Health", { timeout: 15_000 });
});

test("amber, information and not-reached rows leave the menus as they are", async ({ page }) => {
  await signedInWith(page, [], {
    health: rows
      .filter((r) => r.status !== "failed")
      .concat(result("rate-limit", "warn", "Paused")),
  });
  await page.goto("/clients");
  await expect(menu(page).getByRole("link", { name: /^Health/ })).toHaveAccessibleName("Health");

  await page.goto(FLYING_COW);
  await expect(page.locator("h1")).toHaveText("Flying Cow Roofing");
  await expect(menu(page).getByRole("link")).toHaveText(CLIENT_MENU);
});

// A Client's menu since #174: Leads and Activity, its CallSling page, and Config.
const CLIENT_MENU = ["Leads", "Activity", "CallSling", "Config"];

test("a Client's menu shows a red Health link under Setup only while a row has failed", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { health: [...rows] });
  await page.goto(FLYING_COW);

  await expect(menu(page).getByRole("link")).toHaveText([...CLIENT_MENU, /^Health/]);
  await menuShot(page, "2-client-menu", menu(page));

  backend.tables.health[2] = result("allowlist", "ok", "CallSling answered.");
  await expect(menu(page).getByRole("link")).toHaveText(CLIENT_MENU, { timeout: 15_000 });

  backend.tables.health[2] = result("allowlist", "failed", "Your server IP is not authorized");
  await expect(menu(page).getByRole("link")).toHaveText([...CLIENT_MENU, /^Health/], {
    timeout: 15_000,
  });
  await menu(page)
    .getByRole("link", { name: /^Health/ })
    .click();
  await expect(page.locator("h1")).toHaveText("Health");
});

test('"Check now" runs the checks, says what it did, and re-reads Health', async ({ page }) => {
  const backend = await signedInWith(page, [], { health: [...rows] });
  const said = "Asked CallSling once: all OK. Recordings: No recording was waiting.";
  backend.functions["health-check-now"] = () => {
    backend.tables.health[2] = result("allowlist", "ok", "CallSling answered our server.");
    return { status: 200, json: { message: said, results: [] } };
  };
  await page.goto("/health");
  const allowlist = row(page, "CallSling's allowlist");
  await expect(allowlist.getByLabel("Failed")).toBeVisible();

  await page
    .getByRole("region", { name: "CallSling" })
    .getByRole("button", { name: "Check now" })
    .click();

  await expect(page.getByRole("status")).toHaveText(said);
  await expect(allowlist.getByLabel("OK")).toBeVisible();
  await expect.poll(() => backend.functionCalls).toEqual(["health-check-now"]);
  await shot(page, "3-check-now", page.getByRole("region", { name: "CallSling" }));
});

test(`"Check now" says why it couldn't check`, async ({ page }) => {
  const backend = await signedInWith(page, [], { health: [...rows] });
  backend.functions["health-check-now"] = () => ({
    status: 500,
    json: { error: "Check now couldn't finish: permission denied for function record_health" },
  });
  await page.goto("/health");

  await page.getByRole("button", { name: "Check now" }).click();

  await expect(page.getByRole("alert")).toContainText(
    "Check now couldn't finish: permission denied for function record_health",
  );
});
