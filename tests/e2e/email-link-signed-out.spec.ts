// The link sent to a new email, opened in a browser that isn't signed in, as on a phone's mail app.
import { onlyEmailTo } from "../support/mailbox";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { pageHeading, section, signIn, toasted } from "./steps";

test("A teammate opens the link sent to their new email where they aren't signed in, and the link's session is left in no address", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Stefan", "owner");
  const next = "stefan.phone@test.local";
  await page.goto("/settings/account");
  await signIn(page, me);
  await expect(pageHeading(page)).toHaveText("Settings");
  await page.getByRole("textbox", { name: "Email" }).fill(next);
  await page.getByRole("button", { name: "Save account" }).click();
  await toasted(page, "Account saved");
  await expect(section(page, "Account")).toContainText(`We sent a link to ${next}.`);

  // Another browser, signed in nowhere, opens the email's link.
  await page.context().clearCookies();
  const sent = await onlyEmailTo(next);
  await page.setContent(sent.html);
  await page.getByRole("link").click();
  await expect(pageHeading(page)).toHaveText("Sign in");
  await shot("link-opened-signed-out");
  expect(page.url()).not.toContain("access_token");
  expect(page.url()).not.toContain("refresh_token");
});
