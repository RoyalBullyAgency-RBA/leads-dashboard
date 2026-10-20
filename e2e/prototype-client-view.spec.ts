// PROTOTYPE, throwaway: screenshots of the three Client view variants (#39), on the fake backend.
import { test } from "@playwright/test";
import { CLIENT_IDS, signedInWith } from "./fake-backend";

const OUT = process.env["SHOTS"] ?? "test-results/prototype-client-view";

for (const variant of ["B", "D", "E", "F"]) {
  test(`Client view ${variant}`, async ({ page }) => {
    await signedInWith(page, []);
    await page.goto(`/clients/${CLIENT_IDS.anderson}?variant=${variant}`);
    await page.getByText("Prototype " + variant).waitFor();
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${OUT}/${variant}.png` });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${OUT}/${variant}-phone.png`, fullPage: false });
  });
}
