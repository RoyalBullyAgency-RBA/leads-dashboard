import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
// Who's on the team, how they join by an invite link, and what each role may do in Team.
import type { Locator, Page } from "@playwright/test";

import { changedRole, newAccount, newTeammate, type Account } from "../team";
import { expect, test } from "./another";
import { pageHeading, section, signIn, toasted } from "./steps";

/** What the app last copied, pasted as the person who clicked "copy" would. */
const pasted = (page: Page): Promise<string> => page.evaluate(() => navigator.clipboard.readText());

/** A role picker's choices, once it's opened. */
const choices = (page: Page): Locator => page.getByRole("option");

/** A teammate's row in Team, found by the email of the account the journey made. */
const teammateRow = (page: Page, who: Account): Locator =>
  section(page, "Teammates").getByRole("row").filter({ hasText: who.email });

/** An invite link in Team, found by the link the journey made. */
const inviteItem = (page: Page, link: string): Locator =>
  section(page, "Invite links").getByRole("listitem").filter({ hasText: link });

/** Picks a role for a new invite link in Team, creates it, and answers with the link copied. */
async function makeLink(page: Page, role: "Owner" | "Admin" | "Member"): Promise<string> {
  await page.getByRole("combobox", { name: "New invite link" }).click();
  await choices(page)
    .filter({ hasText: new RegExp(`^${role}$`) })
    .click();
  await section(page, "Invite links").getByRole("button", { name: "Create and copy link" }).click();
  await toasted(page, "Invite link copied");
  return pasted(page);
}

/** Signs out from Account, as a teammate does. */
async function signOutFromAccount(page: Page, name: RegExp) {
  await page.getByRole("complementary").getByRole("link", { name }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/sign-in/);
}

test("An owner or admin picks a role, creates an invite link, copies it and sends it themselves", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  await page.goto("/settings/team");
  await signIn(page, owner);
  await expect(pageHeading(page)).toHaveText("Settings");
  const invites = section(page, "Invite links");
  await expect(
    invites.getByText("Each link works once and expires after 24 hours unless revoked sooner.", {
      exact: false,
    }),
  ).toBeVisible();
  await expect(invites.getByRole("button", { name: "Create and copy link" })).toBeVisible();
  await shot("team");

  const role = page.getByRole("combobox", { name: "New invite link" });
  await role.click();
  await expect(choices(page)).toHaveText(["Owner", "Admin", "Member"]);
  await shot("invite-roles");
  await choices(page)
    .filter({ hasText: /^Admin$/ })
    .click();
  await expect(role).toHaveText("Admin");
  await expect(invites.getByText("Everything except changing owners.")).toBeVisible();

  await invites.getByRole("button", { name: "Create and copy link" }).click();
  await toasted(page, "Invite link copied");
  const link = await pasted(page);
  expect(link).toMatch(/^http:\/\/127\.0\.0\.1:\d+\/join\/[\w-]{24}$/);
  await expect(inviteItem(page, link).getByText("Admin", { exact: true })).toBeVisible();
  await shot("invite-made");
});

test("An owner or admin copies an existing invite link again, or revokes it", async ({
  page,
  shot,
}) => {
  const admin = await newTeammate("Priya Nair", "admin");
  await page.goto("/settings/team");
  await signIn(page, admin);
  const link = await makeLink(page, "Member");
  const invite = inviteItem(page, link);
  await expect(invite.getByText("Member", { exact: true })).toBeVisible();

  // Something else lands on the clipboard; Copy puts the link back.
  await page.evaluate(() => navigator.clipboard.writeText("something else"));
  await invite.getByRole("button", { name: "Copy" }).click();
  await toasted(page, "Invite link copied");
  await expect.poll(() => pasted(page)).toBe(link);
  await shot("invite-copied-again");

  await invite.getByRole("button", { name: "Revoke" }).click();
  await toasted(page, "Invite link revoked");
  await expect(inviteItem(page, link)).toHaveCount(0);
  await shot("invite-revoked");

  // The page reads the links again as they were saved.
  await page.reload();
  await expect(section(page, "Invite links")).toBeVisible();
  await expect(inviteItem(page, link)).toHaveCount(0);
});

test("An invited person with no account opens the link, enters a name, email and password and lands on the Dashboard", async ({
  page,
  shot,
  another,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  await page.goto("/settings/team");
  await signIn(page, owner);
  const link = await makeLink(page, "Member");

  const newcomer = await another();
  await newcomer.goto(link);
  await expect(pageHeading(newcomer)).toHaveText("Join the team");
  await expect(newcomer.getByText("You're invited as a Member.")).toBeVisible();
  await shot("join", newcomer);
  const email = "jordan.reyes@test.local";
  await newcomer.getByRole("textbox", { name: "Name" }).fill("Jordan Reyes");
  await newcomer.getByRole("textbox", { name: "Email" }).fill(email);
  await newcomer.getByLabel("Password").fill("jordans-password-1");
  await shot("join-filled", newcomer);
  await newcomer.getByRole("button", { name: "Make account and join" }).click();
  await expect(pageHeading(newcomer)).toHaveText("Overview");
  await expect(
    newcomer.getByRole("complementary").getByRole("link", { name: /Jordan Reyes.*Member/ }),
  ).toBeVisible();
  await shot("joined", newcomer);

  await page.reload();
  const jordan = section(page, "Teammates").getByRole("row").filter({ hasText: email });
  await expect(jordan).toContainText("Jordan Reyes");
  await expect(jordan.getByRole("combobox", { name: "Role for Jordan Reyes" })).toHaveText(
    "Member",
  );
  await jordan.scrollIntoViewIfNeeded();
  await shot("new-member-on-team");
});

test("A person signed in to an account that is not on the team opens an invite link, enters a name and joins", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const stranger = await newAccount("Sam Ortiz");
  await page.goto("/settings/team");
  await signIn(page, owner);
  const link = await makeLink(page, "Admin");
  await signOutFromAccount(page, /Stefan/);

  await signIn(page, stranger);
  await expect(pageHeading(page)).toHaveText("This account isn't on the team");
  await page.goto(link);
  await expect(pageHeading(page)).toHaveText("Join the team");
  await expect(page.getByText(`Signed in as ${stranger.email}.`)).toBeVisible();
  await expect(page.getByText("You're invited as an Admin.")).toBeVisible();
  await page.getByRole("textbox", { name: "Name" }).fill("Sam Ortiz");
  await shot("join-signed-in");
  await page.getByRole("button", { name: "Join the team" }).click();
  await expect(pageHeading(page)).toHaveText("Overview");
  await expect(
    page.getByRole("complementary").getByRole("link", { name: /Sam Ortiz.*Admin/ }),
  ).toBeVisible();
  await shot("joined-as-admin");
});

test("A signed-in person can sign out on the invite page to join with a different account", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const wrong = await newAccount("Sam Personal");
  await page.goto("/settings/team");
  await signIn(page, owner);
  const link = await makeLink(page, "Member");
  await signOutFromAccount(page, /Stefan/);

  await signIn(page, wrong);
  await expect(pageHeading(page)).toHaveText("This account isn't on the team");
  await page.goto(link);
  await expect(page.getByText(`Signed in as ${wrong.email}.`)).toBeVisible();
  await shot("signed-in-as-another-account");

  await page.getByRole("button", { name: "Use another account" }).click();
  await expect(page.getByRole("button", { name: "Make account and join" })).toBeVisible();
  await expect(page.getByText(/^Signed in as/)).toHaveCount(0);
  await shot("signed-out-on-invite");

  const email = "sam.work@test.local";
  await page.getByRole("textbox", { name: "Name" }).fill("Sam Ortiz");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("Password").fill("sams-password-1");
  await page.getByRole("button", { name: "Make account and join" }).click();
  await expect(pageHeading(page)).toHaveText("Overview");
  await expect(
    page.getByRole("complementary").getByRole("link", { name: /Sam Ortiz.*Member/ }),
  ).toBeVisible();
  await shot("joined-with-another-account");
});

test("Someone who opens a revoked or mistyped invite link is told it does not work and is pointed to sign in", async ({
  page,
  shot,
  another,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  await page.goto("/settings/team");
  await signIn(page, owner);
  const link = await makeLink(page, "Member");

  // The link is revoked while someone has its page open: making their account shows it as it is now.
  const late = await another();
  await late.goto(link);
  await expect(pageHeading(late)).toHaveText("Join the team");
  await late.getByRole("textbox", { name: "Name" }).fill("Casey Lin");
  await late.getByRole("textbox", { name: "Email" }).fill("casey.lin@test.local");
  await late.getByLabel("Password").fill("caseys-password-1");
  await inviteItem(page, link).getByRole("button", { name: "Revoke" }).click();
  await toasted(page, "Invite link revoked");
  await expect(inviteItem(page, link)).toHaveCount(0);
  await late.getByRole("button", { name: "Make account and join" }).click();
  await expect(pageHeading(late)).toHaveText("This invite link doesn't work");
  await expect(late.getByRole("textbox")).toHaveCount(0);
  await shot("link-revoked-while-open", late);

  await late.goto(link);
  await expect(pageHeading(late)).toHaveText("This invite link doesn't work");
  await expect(late.getByRole("textbox")).toHaveCount(0);
  await shot("link-revoked", late);

  await late.goto(`${link.slice(0, -1)}_`);
  await expect(pageHeading(late)).toHaveText("This invite link doesn't work");
  await expect(late.getByRole("textbox")).toHaveCount(0);
  await late.getByRole("link", { name: "Sign in" }).click();
  await expect(pageHeading(late)).toHaveText("Sign in");
  await shot("pointed-to-sign-in", late);
});

test("A teammate who opens an invite link while already on the team goes straight to the Dashboard", async ({
  page,
  shot,
  another,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const jordan = await newTeammate("Jordan Reyes", "member");
  await page.goto("/settings/team");
  await signIn(page, owner);
  const link = await makeLink(page, "Owner");

  const jordansPage = await another();
  await jordansPage.goto("/dashboard");
  await signIn(jordansPage, jordan);
  await expect(pageHeading(jordansPage)).toHaveText("Overview");
  await jordansPage.goto(link);
  await expect(jordansPage).toHaveURL(/\/dashboard$/);
  await expect(pageHeading(jordansPage)).toHaveText("Overview");
  // Their role stays as it was: the link's role doesn't change it.
  await expect(
    jordansPage.getByRole("complementary").getByRole("link", { name: /Jordan Reyes.*Member/ }),
  ).toBeVisible();
  await shot("already-on-team", jordansPage);
});

test("An owner changes a teammate's role, or removes a teammate, who can then sign in but sees they are not on the team", async ({
  page,
  shot,
  another,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  const priya = await newTeammate("Priya Nair", "admin");
  const jordan = await newTeammate("Jordan Reyes", "member");

  await page.goto("/settings/team");
  await signIn(page, owner);
  const teammates = section(page, "Teammates");
  await expect(teammates.getByText("4 people can sign in.")).toBeVisible();
  await shot("teammates");

  const priyasRole = teammateRow(page, priya).getByRole("combobox", {
    name: "Role for Priya Nair",
  });
  await expect(priyasRole).toHaveText("Admin");
  await priyasRole.click();
  await expect(choices(page)).toHaveText(["Owner", "Admin", "Member"]);
  await shot("role-choices");
  await choices(page)
    .filter({ hasText: /^Member$/ })
    .click();
  await toasted(page, "Priya Nair is now a Member");
  await expect(priyasRole).toHaveText("Member");
  await shot("priya-member");

  await teammateRow(page, jordan).getByRole("button", { name: "Remove" }).click();
  await toasted(page, "Removed Jordan Reyes");
  await expect(teammateRow(page, jordan)).toHaveCount(0);
  await expect(teammates.getByText("3 people can sign in.")).toBeVisible();
  await shot("jordan-removed");

  // The page reads the team again as it was saved.
  await page.reload();
  await expect(priyasRole).toHaveText("Member");
  await expect(teammateRow(page, jordan)).toHaveCount(0);

  // Jordan can still sign in, and sees only that they aren't on the team.
  const jordansPage = await another();
  await jordansPage.goto("/dashboard");
  await signIn(jordansPage, jordan);
  await expect(pageHeading(jordansPage)).toHaveText("This account isn't on the team");
  await expect(jordansPage.getByRole("link")).toHaveCount(0);
  await expect(jordansPage.getByRole("button", { name: "Sign out" })).toBeVisible();
  await shot("removed-not-on-the-team", jordansPage);
});

test("An admin manages admins and members but cannot make, change or remove an owner, or see an owner invite link", async ({
  page,
  shot,
  another,
}) => {
  const me = await newTeammate("Stefan", "admin");
  const priya = await newTeammate("Priya Nair", "owner");
  const jordan = await newTeammate("Jordan Reyes", "member");
  const sam = await newTeammate("Sam Ortiz", "member");

  // The Owner makes an Owner's link, which the Admin doesn't see.
  const priyasPage = await another();
  await priyasPage.goto("/settings/team");
  await signIn(priyasPage, priya);
  const ownerLink = await makeLink(priyasPage, "Owner");
  await makeLink(priyasPage, "Member");
  const issued = section(priyasPage, "Invite links")
    .getByRole("listitem")
    .filter({ hasText: "Member" });
  await expect(issued).toHaveCount(1);
  await expect.poll(() => pasted(priyasPage)).not.toBe(ownerLink);
  const memberLink = await pasted(priyasPage);
  await expect(issued.locator("code")).toHaveText(memberLink);

  await page.goto("/settings");
  await signIn(page, me);
  const sections = page.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("link")).toHaveText(["Account", "Team"]);
  await sections.getByRole("link", { name: "Team" }).click();
  await expect(page).toHaveURL(/\/settings\/team$/);

  const priyasRow = teammateRow(page, priya);
  await expect(priyasRow.getByRole("cell").nth(1)).toHaveText("Owner");
  await expect(priyasRow.getByRole("combobox")).toHaveCount(0);
  await expect(priyasRow.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await expect(section(page, "Invite links").getByRole("listitem")).toHaveCount(1);
  await expect(inviteItem(page, memberLink)).toBeVisible();
  await expect(inviteItem(page, ownerLink)).toHaveCount(0);
  await shot("owners-locked");

  const role = page.getByRole("combobox", { name: "New invite link" });
  await role.click();
  await expect(choices(page)).toHaveText(["Admin", "Member"]);
  await shot("invite-roles-without-owner");
  await page.keyboard.press("Escape");

  const jordansRole = teammateRow(page, jordan).getByRole("combobox", {
    name: "Role for Jordan Reyes",
  });
  await jordansRole.click();
  await expect(choices(page)).toHaveText(["Admin", "Member"]);
  await shot("teammate-roles-without-owner");
  await choices(page)
    .filter({ hasText: /^Admin$/ })
    .click();
  await toasted(page, "Jordan Reyes is now an Admin");
  await expect(jordansRole).toHaveText("Admin");
  await shot("jordan-admin");

  await teammateRow(page, sam).getByRole("button", { name: "Remove" }).click();
  await toasted(page, "Removed Sam Ortiz");
  await expect(teammateRow(page, sam)).toHaveCount(0);
  await shot("sam-removed");

  // The page reads the team again as it was saved.
  await page.reload();
  await expect(jordansRole).toHaveText("Admin");
  await expect(teammateRow(page, sam)).toHaveCount(0);
});

test("Nobody changes their own role or removes themselves", async ({ page, shot }) => {
  const owner = await newTeammate("Stefan", "owner");
  await newTeammate("Priya Nair", "admin");
  await page.goto("/settings/team");
  await signIn(page, owner);
  const mine = teammateRow(page, owner);
  await expect(mine).toContainText("Stefan (you)");
  await expect(mine.getByRole("cell").nth(1)).toHaveText("Owner");
  await expect(mine.getByRole("combobox")).toHaveCount(0);
  await expect(mine.getByRole("button", { name: "Remove" })).toHaveCount(0);
  await shot("own-row-locked");
});

test("A member does not see Team in Settings and cannot open it by its address", async ({
  page,
  shot,
}) => {
  const me = await newTeammate("Jordan Reyes", "member");
  await page.goto("/settings");
  await signIn(page, me);
  await expect(page).toHaveURL(/\/settings\/account$/);
  const sections = page.getByRole("navigation", { name: "Sections" });
  await expect(sections.getByRole("link")).toHaveText(["Account"]);
  await shot("settings-without-team");

  await page.goto("/settings/team");
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(section(page, "Account")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Invite links" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Teammates" })).toHaveCount(0);
  await shot("team-by-address");
});

test("When someone else changed a teammate first, a role change is refused and the role as saved is shown", async ({
  page,
  shot,
}) => {
  const owner = await newTeammate("Priya Nair", "owner");
  const jordan = await newTeammate("Jordan Reyes", "member");
  await page.goto("/settings/team");
  await signIn(page, owner);
  const picker = teammateRow(page, jordan).getByRole("combobox", {
    name: "Role for Jordan Reyes",
  });
  await expect(picker).toHaveText("Member");
  await shot("reads-member-role");

  // Someone else makes Jordan an Admin while this page still shows Member.
  await changedRole(jordan, "admin");
  await picker.click();
  await choices(page)
    .filter({ hasText: /^Owner$/ })
    .click();
  await toasted(page, "Someone else changed this teammate first. Their role as saved is shown.");
  await expect(picker).toHaveText("Admin");
  await shot("teammate-changed-first");
});

test("An invitee joins once and the owner sees the used link disappear", async ({
  page,
  another,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  await page.goto("/settings/team");
  await signIn(page, owner);
  const link = await makeLink(page, "Member");
  const invitee = await another();
  await invitee.goto(link);
  await invitee.getByRole("textbox", { name: "Name" }).fill("Jo Harris");
  await invitee.getByRole("textbox", { name: "Email" }).fill("jo@test.local");
  await invitee.getByLabel("Password").fill("jo-password-safe");
  await invitee.getByRole("button", { name: "Make account and join" }).click();
  await expect(pageHeading(invitee)).toHaveText("Overview");
  await page.reload();
  await expect(section(page, "Teammates")).toContainText("Jo Harris");
  await expect(inviteItem(page, link)).toHaveCount(0);
  await shot("redeemed");
  const replay = await another();
  await replay.goto(link);
  await expect(pageHeading(replay)).toHaveText("This invite link doesn't work");
  await shot("replay", replay);
});
test("An owner sees expired links disappear and invitees cannot use them", async ({
  page,
  another,
  shot,
}) => {
  const owner = await newTeammate("Stefan", "owner");
  await page.goto("/settings/team");
  await signIn(page, owner);
  const link = await makeLink(page, "Member");
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  await db
    .from("invites")
    .update({ made_at: "2020-01-01T00:00:00Z" })
    .eq("token", link.split("/").at(-1) ?? "")
    .select()
    .single()
    .throwOnError();
  await page.reload();
  await expect(section(page, "Invite links")).toBeVisible();
  await expect(inviteItem(page, link)).toHaveCount(0);
  await shot("expired-list");
  const late = await another();
  await late.goto(link);
  await expect(pageHeading(late)).toHaveText("This invite link doesn't work");
  await shot("expired", late);
});
