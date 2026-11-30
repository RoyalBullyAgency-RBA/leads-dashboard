import { expect, test } from "@playwright/test";
import { defined } from "../src/test/defined";
import { SIGNED_IN_USER_ID, signedInWith, type FakeStaff } from "./fake-backend";
import { screenshots } from "./helpers";

const shot = screenshots(241);

test.use({ timezoneId: "America/Chicago" });

const JAMIE = "00000000-0000-4000-8000-0000000000aa";
const staffList = (): FakeStaff[] => [
  {
    user_id: SIGNED_IN_USER_ID,
    email: "stefan@example.com",
    added_at: "2026-11-20T18:00:00Z",
    added_by: null,
  },
  {
    user_id: JAMIE,
    email: "jamie@example.com",
    added_at: "2026-11-20T18:05:00Z",
    added_by: "stefan@example.com",
  },
];

test("the Staff page lists the staff, and a staff member removes another but not themselves", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { staff: staffList() });
  await page.goto("/clients");
  await page.getByRole("link", { name: "Staff" }).first().click();

  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Staff");
  const me = page.getByRole("group", { name: "stefan@example.com" });
  const jamie = page.getByRole("group", { name: "jamie@example.com" });
  await expect(me).toContainText("You");
  await expect(me.getByRole("button", { name: /Remove/ })).toHaveCount(0);
  await expect(jamie).toContainText("Added Nov 20, 2026 by stefan@example.com");
  await shot(page, "3-staff");

  await jamie.getByRole("button", { name: "Remove jamie@example.com" }).click();

  await expect(jamie).toHaveCount(0);
  await expect
    .poll(() => backend.writes)
    .toEqual([
      { table: "staff", method: "DELETE", filters: { user_id: `eq.${JAMIE}` }, body: null },
    ]);
});

test("adding someone with no password invites them by email", async ({ page }) => {
  const staff = staffList();
  const backend = await signedInWith(page, [], { staff });
  backend.functions["staff-add"] = () => {
    staff.push({
      user_id: "00000000-0000-4000-8000-0000000000bb",
      email: "new@example.com",
      added_at: "2026-11-20T18:10:00Z",
      added_by: "stefan@example.com",
    });
    return { status: 200, json: { outcome: "invited" } };
  };
  await page.goto("/staff");

  await page.getByLabel("Email").fill("new@example.com");
  const sent = page.waitForRequest(/\/functions\/v1\/staff-add$/);
  await page.getByRole("button", { name: "Add", exact: true }).click();

  expect((await sent).postDataJSON()).toEqual({ email: "new@example.com" });
  await expect(page.getByRole("status")).toHaveText(
    "new@example.com is added and has an invite in their email.",
  );
  await expect(page.getByRole("group", { name: "new@example.com" })).toBeVisible();
  await expect(page.getByLabel("Email")).toHaveValue("");
  await shot(page, "4-staff-added");
});

test("adding someone listed who never accepted their invite sends it again", async ({ page }) => {
  const backend = await signedInWith(page, [], { staff: staffList() });
  backend.functions["staff-add"] = () => ({ status: 200, json: { outcome: "reinvited" } });
  await page.goto("/staff");

  await page.getByLabel("Email").fill("jamie@example.com");
  const sent = page.waitForRequest(/\/functions\/v1\/staff-add$/);
  await page.getByRole("button", { name: "Add", exact: true }).click();

  expect((await sent).postDataJSON()).toEqual({ email: "jamie@example.com" });
  await expect(page.getByRole("status")).toHaveText(
    "jamie@example.com is on the staff list and hadn't accepted their invite, so it's sent again.",
  );
});

test("adding someone with a password sends it, and the function's refusal is shown", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { staff: staffList() });
  backend.functions["staff-add"] = () => ({
    status: 400,
    json: { error: "A password needs at least 8 characters." },
  });
  await page.goto("/staff");

  await page.getByLabel("Email").fill("new@example.com");
  await page.getByLabel("Password (optional)").fill("long-enough-password");
  const sent = page.waitForRequest(/\/functions\/v1\/staff-add$/);
  await page.getByRole("button", { name: "Add", exact: true }).click();

  expect((await sent).postDataJSON()).toEqual({
    email: "new@example.com",
    password: "long-enough-password",
  });
  await expect(page.getByRole("alert")).toHaveText("A password needs at least 8 characters.");
});

test("an account not on the staff list sees no page, only that it isn't staff", async ({
  page,
}) => {
  const backend = await signedInWith(page, [], { staff: [] });
  await page.goto("/clients");

  await expect(page.getByRole("heading", { name: "Not on the staff list" })).toBeVisible();
  await expect(page.getByText("You're signed in as stefan@example.com")).toBeVisible();
  await expect(page.getByRole("link", { name: "Clients" })).toHaveCount(0);
  await expect.poll(() => backend.functionCalls).toEqual([]);
  await shot(page, "5-not-staff");

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("a staff member added by nobody recorded, or by an empty name, says only when", async ({
  page,
}) => {
  const [me, jamie] = staffList();
  await signedInWith(page, [], {
    staff: [defined(me), { ...defined(jamie), added_by: "" }],
  });
  await page.goto("/staff");

  await expect(page.getByRole("group", { name: "stefan@example.com" }).locator("p")).toHaveText(
    "Added Nov 20, 2026",
  );
  await expect(page.getByRole("group", { name: "jamie@example.com" }).locator("p")).toHaveText(
    "Added Nov 20, 2026",
  );
});
