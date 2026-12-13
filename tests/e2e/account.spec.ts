// A teammate's own account: Settings, Account.
import { onlyEmailTo } from "../support/mailbox";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, section, signIn, toasted } from "./steps";

test("A teammate signs out from Account and lands on the sign-in page", async ({ page, shot }) => {
  const me = await newTeammate("Stefan", "member");
  await page.goto("/settings/account");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Settings");
  const signOut = section(page, "Sign out");
  await expect(signOut.getByRole("button", { name: "Sign out" })).toBeVisible();
  await signOut.scrollIntoViewIfNeeded();
  await shot("account-sign-out");

  await signOut.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(pageHeading(page)).toHaveText("Sign in");
  await shot("signed-out");

  // Signed out for real: the app's pages send them to sign in again.
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fdashboard$/);
  await expect(pageHeading(page)).toHaveText("Sign in");
});

test("A teammate changes their name in Account and saves it", async ({ page, shot }) => {
  const me = await newTeammate("Stefan", "owner");
  await page.goto("/dashboard");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Dashboard");

  const sidebar = page.getByRole("complementary");
  await sidebar.getByRole("link", { name: /Stefan/ }).click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  const name = page.getByRole("textbox", { name: "Name" });
  await expect(name).toHaveValue("Stefan");
  const save = page.getByRole("button", { name: "Save account" });
  await expect(save).toBeDisabled();
  await shot("account");

  await name.fill("Stefan Marsh");
  await expect(save).toBeEnabled();
  await shot("name-typed");
  await save.click();
  await toasted(page, "Account saved");
  await expect(sidebar.getByRole("link", { name: /Stefan Marsh/ })).toBeVisible();
  await expect(save).toBeDisabled();
  await shot("name-saved");

  // Saved for good: it's there after a reload.
  await page.reload();
  await expect(name).toHaveValue("Stefan Marsh");
  await expect(sidebar.getByRole("link", { name: /Stefan Marsh/ })).toBeVisible();
});

test("A teammate changes their password with their current one and a new one, and stays signed in", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Stefan", "owner", "old-password-1");
  await page.goto("/settings/account");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Settings");

  const password = section(page, "Password");
  const change = password.getByRole("button", { name: "Change password" });
  await expect(change).toBeDisabled();
  await page.getByLabel("Current password").fill("not-my-password");
  await page.getByLabel("New password").fill("short");
  await expect(change).toBeDisabled();
  await page.getByLabel("New password").fill("a-new-password-22");
  await expect(change).toBeEnabled();
  await change.click();
  await toasted(page, "That isn't your current password.");
  await password.scrollIntoViewIfNeeded();
  await shot("wrong-current-password");

  await page.getByLabel("Current password").fill("old-password-1");
  await password.scrollIntoViewIfNeeded();
  await shot("password-typed");
  await change.click();
  await toasted(page, "Password changed");
  await expect(page.getByLabel("Current password")).toHaveValue("");
  await expect(page.getByLabel("New password")).toHaveValue("");
  await expect(change).toBeDisabled();
  await shot("password-changed");

  // Still signed in after the change: the page comes back as it was.
  await page.reload();
  await expect(pageHeading(page)).toHaveText("Settings");
  await expect(page.getByRole("complementary").getByRole("link", { name: /Stefan/ })).toBeVisible();

  // The next sign-in takes the new password, and no longer the old one.
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, me, "old-password-1");
  await expect(page.getByRole("alert")).toHaveText("That email and password don't match.");
  await signIn(page, me, "a-new-password-22");
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await shot("signed-in-with-new-password");
});

test("A teammate enters a new email in Account, is told a link went to it, keeps signing in with the old one until they open it, and then lands back on Account with the new email", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Stefan", "owner");
  const next = "stefan.new@test.local";
  await page.goto("/settings/account");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Settings");
  const account = section(page, "Account");
  const email = page.getByRole("textbox", { name: "Email" });
  await expect(email).toHaveValue(me.email);
  await expect(account).toContainText(
    "If you change it, we send a confirmation link to the new address first.",
  );
  await shot("account");

  await email.fill(next);
  const save = page.getByRole("button", { name: "Save account" });
  await expect(save).toBeEnabled();
  await shot("email-typed");
  await save.click();
  await toasted(page, "Account saved");
  await expect(email).toHaveValue(next);
  await expect(account).toContainText(
    `We sent a link to ${next}. Until it's opened, you sign in with ${me.email}.`,
  );
  await expect(save).toBeDisabled();
  await shot("link-sent");

  // Until the link is opened, sign-in takes the old email, and Account still says a link went out.
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, { ...me, email: next });
  await expect(page.getByRole("alert")).toHaveText("That email and password don't match.");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await page.goto("/settings/account");
  await expect(account).toContainText(`We sent a link to ${next}.`);
  await shot("still-the-old-email");

  // The email the auth server sent to the new address, opened and its link followed as the person
  // would in their mail: where the app asked the link to land is where it lands, back on Account.
  const sent = await onlyEmailTo(next);
  expect(sent.subject).toBe("Confirm your new email address");
  await page.setContent(sent.html);
  await page.getByRole("link").click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(email).toHaveValue(next);
  await expect(account).toContainText(
    "If you change it, we send a confirmation link to the new address first.",
  );
  await shot("email-changed");

  // Sign-in takes the new email, and no longer the old one.
  await page.getByRole("button", { name: "Sign out" }).click();
  await signIn(page, me);
  await expect(page.getByRole("alert")).toHaveText("That email and password don't match.");
  await signIn(page, { ...me, email: next });
  await expect(pageHeading(page)).toHaveText("Dashboard");
});
