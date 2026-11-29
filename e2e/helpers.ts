import type { Locator, Page } from "@playwright/test";

// The page scrolls inside the shell, so a full-page screenshot would stop at the fold.
const SCREENS_DIR =
  process.env["SCREENS"] === "1" ? ".scratch/leads-dashboard/screens" : "test-results/screens";

export function screenshots(ticket: number) {
  return async (page: Page, name: string, scrollTo?: Locator) => {
    await scrollTo?.scrollIntoViewIfNeeded();
    // Transitions and animations jump to their end, so a shot never catches a colour mid-change.
    await page.screenshot({
      path: `${SCREENS_DIR}/${String(ticket)}/${name}.png`,
      animations: "disabled",
    });
  };
}

export const switcher = (page: Page) => page.getByRole("button", { name: /^Switch Client/ });
export const switcherOptions = (page: Page) =>
  page.getByRole("dialog").getByRole("listbox").getByRole("option");
export const switcherOption = (page: Page, name: string | RegExp) =>
  page.getByRole("dialog").getByRole("listbox").getByRole("option", { name });

export const leadRows = (page: Page) =>
  page.getByRole("region", { name: "Leads", exact: true }).locator("li > button");
export const leadPanel = (page: Page) => page.getByRole("region", { name: "Lead", exact: true });
