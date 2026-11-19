// What the browser tests share besides the fake backend: the tickets' screenshots and the Client
// switcher.
import type { Locator, Page } from "@playwright/test";

// Screenshots for ticket N go to test-results/screens/N/, or to the committed
// .scratch/leads-dashboard/screens/N/ only with SCREENS=1, so an ordinary run leaves the tree clean
// (retro, 2026-10-18: every run rewrote other tickets' images). The page scrolls inside the shell,
// not the window, so a full-page screenshot would stop at the fold: the shot is taken with
// `scrollTo` scrolled into view instead.
const SCREENS_DIR =
  process.env["SCREENS"] === "1" ? ".scratch/leads-dashboard/screens" : "test-results/screens";

export function screenshots(ticket: number) {
  return async (page: Page, name: string, scrollTo?: Locator) => {
    await scrollTo?.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300); // let colour transitions finish
    await page.screenshot({ path: `${SCREENS_DIR}/${ticket}/${name}.png` });
  };
}

export const switcher = (page: Page) => page.getByRole("button", { name: /^Switch Client/ });
// A choice in the open switcher, a combobox since #174.
export const switcherOptions = (page: Page) =>
  page.getByRole("dialog").getByRole("listbox").getByRole("option");
export const switcherOption = (page: Page, name: string | RegExp) =>
  page.getByRole("dialog").getByRole("listbox").getByRole("option", { name });

// A Client's view (#51): the rows of its list of Leads, one per Lead, and the open Lead.
export const leadRows = (page: Page) =>
  page.getByRole("region", { name: "Leads", exact: true }).locator("li > button");
export const leadPanel = (page: Page) => page.getByRole("region", { name: "Lead", exact: true });
