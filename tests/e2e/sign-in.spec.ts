// Signing in, the only way into the app, and who gets past it.
import { newAccount, newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, signIn } from "./steps";

test("A teammate signs in with their email and password and lands on the page they asked for, or the Dashboard", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Priya Nair", "admin");
  await page.goto("/sign-in");
  await expect(pageHeading(page)).toHaveText("Sign in");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await shot("sign-in");

  // Asked for no page: the Dashboard.
  await signIn(page, me);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await shot("dashboard");

  // Asked for Account before signing in: Account.
  await page
    .getByRole("complementary")
    .getByRole("link", { name: /Priya Nair/ })
    .click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await page.goto("/settings/account");
  await signIn(page, me);
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("Priya Nair");
  await shot("asked-for-page");
});

test("Someone who enters a wrong email or password sees one message that does not say which was wrong", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Priya Nair", "admin");
  await page.goto("/sign-in");

  await signIn(page, me, "not-the-password");
  const alert = page.getByRole("alert");
  await expect(alert).toHaveText("That email and password don't match.");
  await expect(page).toHaveURL(/\/sign-in/);
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue(me.email);
  await shot("wrong-password");

  // An email no account has gets the very same words.
  await signIn(page, { ...me, email: "nobody.here@test.local" });
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveValue("nobody.here@test.local");
  await expect(alert).toHaveText("That email and password don't match.");
  await expect(page).toHaveURL(/\/sign-in/);
  await shot("wrong-email");
});

test("A signed-out person who opens an app page is sent to sign in and comes back to that page afterwards", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Priya Nair", "admin");
  await page.goto("/settings/account");
  await expect(page).toHaveURL(/\/sign-in\?next=%2Fsettings%2Faccount$/);
  await expect(pageHeading(page)).toHaveText("Sign in");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await shot("sent-to-sign-in");

  await signIn(page, me);
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(pageHeading(page)).toHaveText("Settings");
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("Priya Nair");
  await shot("back-on-the-page");
});

test("A signed-in person who opens the sign-in page or the bare address is taken to the Dashboard", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Priya Nair", "admin");
  await page.goto("/");
  await expect(page).toHaveURL(/\/sign-in/);
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Dashboard");

  await page.goto("/sign-in");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await shot("from-sign-in");

  await page.goto("/");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(pageHeading(page)).toHaveText("Dashboard");
  await shot("from-bare-address");
});

test("Someone signed in to an account that is not on the team sees only that it is not on the team, and a Sign out button", async ({
  page,
  shot,
}) => {
  const stranger = await newAccount("Sam Stranger");
  await page.goto("/dashboard");
  await signIn(page, stranger);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(pageHeading(page)).toHaveText("This account isn't on the team");
  await expect(page.getByRole("complementary")).toHaveCount(0);
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await shot("not-on-team");

  // Every app page shows the same.
  await page.goto("/settings/account");
  await expect(pageHeading(page)).toHaveText("This account isn't on the team");
  await expect(page.getByRole("textbox")).toHaveCount(0);

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in$/);
  await expect(pageHeading(page)).toHaveText("Sign in");
  await shot("signed-out");
});
