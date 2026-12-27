// A click between the team's pages asks the server only for what the new page shows. Who is signed
// in was read when the tab came into the team's pages, and is kept while it stays there
// (src/lib/kept-reads.ts): asked again on each click, it made every click wait for it, and a page
// with reads of its own, such as Team, waited for both, one after the other. What a click asked for
// is counted, never timed (fixtures.ts, `clicks`), so this holds on a slow machine as on a fast one.
import type { Page } from "@playwright/test";

import { repeatedReads } from "../support/clicks";
import { newTeammate } from "../team";
import { recordedEntry } from "../support/entry";
import { expect, test } from "./fixtures";
import { pageHeading, section } from "./steps";

const sidebar = (page: Page) => page.getByRole("navigation", { name: "Main" });
const sections = (page: Page) => page.getByRole("navigation", { name: "Sections" });

test("A teammate clicks between the app's pages, and each click asks the server once at most, for its page only", async ({
  page,
  clicks,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in/);
  await page.getByRole("textbox", { name: "Email" }).fill(owner.email);
  await page.getByLabel("Password").fill(owner.password);
  await shot("sign-in");

  // Both product versions use /dashboard. The route and read limits stay fixed.
  const destination = /^(Dashboard|Overview)$/;
  const dashboard = pageHeading(page).filter({ hasText: destination });
  const account = section(page, "Account");
  const team = page.getByRole("heading", { name: "Teammates", level: 2 });
  // Signing in, then who that is: the read the team's pages keep, made once here, and the reason
  // each later click needs only its page's own.
  const entered = await clicks.click(page.getByRole("button", { name: "Sign in" }), dashboard);
  await shot("dashboard");
  const walked = [
    await clicks.click(sidebar(page).getByRole("link", { name: "Settings" }), account),
  ];
  await shot("account");
  walked.push(await clicks.click(sections(page).getByRole("link", { name: "Team" }), team));
  await shot("team");
  const home = sidebar(page).getByRole("link", { name: destination });
  await expect(home).toHaveAttribute("href", "/dashboard");
  walked.push(await clicks.click(home, dashboard));
  await expect(dashboard).toHaveText(destination);
  await shot("dashboard-again");
  walked.push(await clicks.click(sidebar(page).getByRole("link", { name: "Settings" }), account));
  await shot("account-again");
  walked.push(await clicks.click(sections(page).getByRole("link", { name: "Team" }), team));
  await shot("team-again");

  expect(walked.map((click) => click.page)).toEqual([
    "/settings/account",
    "/settings/team",
    "/dashboard",
    "/settings/account",
    "/settings/team",
  ]);
  // A silent recorder must fail even when entry reads run in parallel.
  expect(recordedEntry(entered.calls), "Entry records server calls").toBe(true);
  expect(repeatedReads(walked), "Reads asked again on a click inside the layout").toEqual([]);
  for (const click of [entered, ...walked]) {
    expect(click.documents, `${click.page} loaded a whole page`).toBe(0);
  }
  for (const click of walked) {
    expect(
      click.rounds,
      `${click.page} waited on server calls one after another`,
    ).toBeLessThanOrEqual(1);
  }
});
