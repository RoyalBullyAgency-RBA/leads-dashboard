// What the browser tests share besides the fake backend: the tickets' screenshots and the Client
// switcher.
import type { Locator, Page } from "@playwright/test";

// Screenshots for ticket N go to .scratch/leads-dashboard/screens/N/. The page scrolls inside the
// shell, not the window, so a full-page screenshot would stop at the fold: the shot is taken with
// `scrollTo` scrolled into view instead.
export function screenshots(ticket: number) {
  return async (page: Page, name: string, scrollTo?: Locator) => {
    await scrollTo?.scrollIntoViewIfNeeded();
    await page.waitForTimeout(300); // let colour transitions finish
    await page.screenshot({ path: `.scratch/leads-dashboard/screens/${ticket}/${name}.png` });
  };
}

export const switcher = (page: Page) => page.getByRole("button", { name: /^Switch Client/ });
