// The app frame: the sidebar, on a wide screen and on a phone, around the Dashboard.
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

test("A teammate hides or shows the sidebar with its toggle or Ctrl+B, and it stays as they left it on the next visit", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Stefan", "member");
  await page.goto("/dashboard");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Overview");
  const toggle = page.getByRole("button", { name: "Toggle sidebar" });
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await shot("sidebar-shown");

  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(nav).toBeHidden();
  await shot("sidebar-hidden");

  // The next visit finds it as it was left.
  await page.reload();
  await expect(pageHeading(page)).toHaveText("Overview");
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  await expect(nav).toBeHidden();
  await shot("sidebar-still-hidden");

  // Ctrl+B brings it back, and it stays.
  await expect(toggle).toBeEnabled();
  await page.keyboard.press("Control+b");
  await expect(nav).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(nav).toBeVisible();
  await shot("sidebar-back");

  // And Ctrl+B hides it again.
  await page.keyboard.press("Control+b");
  await expect(nav).toBeHidden();
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
});

test("On a phone, the sidebar opens over the page and closes when a page is picked, even the one already open", async ({
  page,
  shot,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const me = await newTeammate("Priya Nair", "admin");
  await page.goto("/dashboard");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Overview");
  const toggle = page.getByRole("button", { name: "Toggle sidebar" });
  const menu = page.getByRole("dialog", { name: "Menu" });
  await expect(menu).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeHidden();
  await shot("phone-dashboard");

  await toggle.click();
  await expect(menu).toBeVisible();
  await expect(menu.getByRole("link", { name: "Settings" })).toBeVisible();
  await shot("phone-menu-open");

  await menu.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(pageHeading(page)).toHaveText("Settings");
  await expect(menu).toBeHidden();
  await shot("phone-settings");

  // The page already open closes it too.
  await toggle.click();
  await expect(menu).toBeVisible();
  await menu.getByRole("link", { name: /Priya Nair/ }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(menu).toBeHidden();
  await shot("phone-same-page");
});

test("The sidebar links to Dashboard and Settings, and its footer shows the teammate's initials, name and role and links to Account", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Jordan Reyes", "admin");
  await page.goto("/dashboard");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Overview");
  const sidebar = page.getByRole("complementary");
  const nav = sidebar.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link")).toHaveText(["Overview", "Clients", "Settings"]);
  const footer = sidebar.getByRole("link", { name: /Jordan Reyes/ });
  await expect(footer).toHaveText("JRJordan ReyesAdmin");
  await shot("sidebar");

  await nav.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(pageHeading(page)).toHaveText("Settings");
  await shot("settings");

  await nav.getByRole("link", { name: "Overview" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(pageHeading(page)).toHaveText("Overview");

  await footer.click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("Jordan Reyes");
  await shot("account-from-footer");
});

test("A teammate lands on a placeholder Dashboard page inside the app frame", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Stefan", "owner");
  await page.goto("/");
  await signIn(page, me);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page).toHaveTitle("Dashboard · Leads Dashboard");
  await expect(pageHeading(page)).toHaveText("Overview");
  await expect(page.getByRole("main")).toContainText("Tracked activity by client.");
  const sidebar = page.getByRole("complementary");
  await expect(sidebar.getByRole("link", { name: "Leads Dashboard" })).toBeVisible();
  await expect(sidebar.getByRole("link", { name: "Overview", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const body = page.locator("body");
  await expect(body).toHaveCSS("font-family", /^"Inter Variable"/);
  await expect(body).toHaveCSS("font-size", "14px");
  await expect(body).toHaveCSS("line-height", "20px");
  await expect(body).toHaveCSS("background-color", "oklch(0.178 0.004 285.9)");
  await expect(sidebar).toHaveCSS("background-color", "oklch(0.155 0.003 286)");
  await expect(pageHeading(page)).toHaveCSS("font-size", "24px");
  await expect
    .poll(() =>
      page.evaluate(() =>
        Array.from(document.fonts).some(
          (face) => face.family === "Inter Variable" && face.status === "loaded",
        ),
      ),
    )
    .toBe(true);
  await shot("dashboard");
});
