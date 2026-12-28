// A tab keeps who is signed in while it stays inside the team's pages (src/lib/kept-reads.ts), so
// a click doesn't ask the server for it again. A session ended in another tab of the same browser
// is then found by the next click's own reads, which the server refuses: that click sends the
// person to sign in, as it did before the reads were kept, and signing in opens what they clicked.
import type { Page } from "@playwright/test";

import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, section, signIn } from "./steps";

const sections = (page: Page) => page.getByRole("navigation", { name: "Sections" });

/** Notes whether the page ever shows the failed page's heading, however briefly. */
const watchForFailure = (page: Page) =>
  page.evaluate(() => {
    const seen = () => document.body.innerText.includes("This page didn't load");
    Reflect.set(window, "failureShown", seen());
    new MutationObserver(() => {
      if (seen()) Reflect.set(window, "failureShown", true);
    }).observe(document.body, { childList: true, subtree: true, characterData: true });
  });

const failureShown = (page: Page) =>
  page.evaluate(() => Reflect.get(window, "failureShown") === true);

/** Stands in for Lovable's error reporting, keeping the boundary each failure is reported from. */
const recordReports = (page: Page) =>
  page.addInitScript(() => {
    const boundaries: unknown[] = [];
    Reflect.set(window, "reportedBoundaries", boundaries);
    Reflect.set(window, "__lovableEvents", {
      captureException: (_error: unknown, context?: Record<string, unknown>) => {
        boundaries.push(context?.["boundary"]);
      },
    });
  });

const reportedBoundaries = (page: Page) =>
  page.evaluate((): unknown => Reflect.get(window, "reportedBoundaries"));

test("A teammate signed out in another tab is sent to sign in on their next click, and comes back to the page they clicked after signing in", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const account = section(page, "Account");
  const team = page.getByRole("heading", { name: "Teammates", level: 2 });

  await page.goto("/settings/account");
  await signIn(page, owner);
  await expect(account).toBeVisible();
  await expect(pageHeading(page)).toHaveText("Settings");
  await shot("account");

  // The same browser, another tab: signing out there ends the session both tabs share.
  const other = await page.context().newPage();
  await other.goto("/settings/account");
  const signOutPanel = section(other, "Sign out");
  await expect(signOutPanel).toBeVisible();
  await shot("account-in-another-tab", other);
  await signOutPanel.getByRole("button", { name: "Sign out" }).click();
  await expect(other).toHaveURL(/\/sign-in/);
  await expect(other.getByRole("button", { name: "Sign in" })).toBeVisible();
  await shot("signed-out-in-another-tab", other);
  await other.close();

  // Back in the first tab, which never left sight, the next click finds the session gone.
  await watchForFailure(page);
  await sections(page).getByRole("link", { name: "Team" }).click();
  await expect(page).toHaveURL(
    (url) => url.pathname === "/sign-in" && url.searchParams.get("next") === "/settings/team",
  );
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  expect(await failureShown(page), "The click showed This page didn't load").toBe(false);
  await shot("sent-to-sign-in");

  await signIn(page, owner);
  await expect(page).toHaveURL("/settings/team");
  await expect(team).toBeVisible();
  await shot("team-after-signing-in");
});

test("A teammate still signed in whose page fails to load is shown This page didn't load, and Try again opens it", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const account = section(page, "Account");
  const team = page.getByRole("heading", { name: "Teammates", level: 2 });
  const failed = page.getByRole("heading", { name: "This page didn't load", level: 1 });

  await recordReports(page);
  await page.goto("/settings/account");
  await signIn(page, owner);
  await expect(account).toBeVisible();
  await shot("account");

  // The click's one call, for the team, fails on the server; every call after it is answered,
  // the one asking who is signed in among them.
  let fails = 1;
  await page.route("**/_serverFn/**", (route) => {
    if (fails === 0) return route.continue();
    fails -= 1;
    return route.fulfill({ status: 500, contentType: "text/plain", body: "planted" });
  });
  await sections(page).getByRole("link", { name: "Team" }).click();
  await expect(failed).toBeVisible();
  await expect(page).toHaveURL("/settings/team");
  // The report says a team page failed, not the whole app.
  await expect.poll(() => reportedBoundaries(page)).toEqual(["tanstack_team_error_component"]);
  await shot("page-failed");

  await page.getByRole("button", { name: "Try again" }).click();
  await expect(team).toBeVisible();
  await expect(failed).toBeHidden();
  await shot("team-after-trying-again");
});
