// #241: the entry page has no sign-up. Staff sign in with a password or a link emailed to an
// account that already exists; asking for a link never makes an account. Signed out here, so only
// the sign-in requests are answered. Screenshots go to .scratch/leads-dashboard/screens/241/.
import { expect, test, type Page, type Request } from "@playwright/test";
import { screenshots } from "./helpers";

const shot = screenshots(241);
const AUTH = "https://qvlbxkbnzshkpoogcdil.supabase.co/auth/v1/";

// Answers the link request with `status` and `body`; every other request to the project is
// refused, so nothing reaches the live backend.
async function signedOut(page: Page, otp: { status: number; json: unknown }) {
  const asked: Request[] = [];
  await page.route("https://qvlbxkbnzshkpoogcdil.supabase.co/**", async (route) => {
    if (route.request().url().startsWith(`${AUTH}otp`)) {
      asked.push(route.request());
      return route.fulfill(otp);
    }
    return route.fulfill({ status: 401, json: { message: "Not faked" } });
  });
  return asked;
}

test("the entry page signs in and offers no account", async ({ page }) => {
  await signedOut(page, { status: 200, json: {} });
  await page.goto("/");

  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toBeVisible();
  await expect(page.getByText(/create (an |your )?account/i)).toHaveCount(0);
  await expect(page.getByRole("tab")).toHaveCount(0);
  await expect(page.getByLabel("Full name")).toHaveCount(0);
  await shot(page, "1-sign-in");
});

test("a sign-in link is emailed to an existing account only, never making one", async ({
  page,
}) => {
  const asked = await signedOut(page, { status: 200, json: {} });
  await page.goto("/");

  await page.getByLabel("Email").fill("jamie@example.com");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();

  await expect(page.getByRole("status")).toHaveText(
    "A sign-in link is on its way to jamie@example.com. Open it on this device.",
  );
  await expect.poll(() => asked.length).toBe(1);
  const [request] = asked;
  expect(request!.postDataJSON()).toMatchObject({
    email: "jamie@example.com",
    create_user: false,
  });
  await shot(page, "2-link-sent");
});

test("a link asked for an email with no account says to ask staff", async ({ page }) => {
  await signedOut(page, {
    status: 422,
    json: { code: 422, error_code: "otp_disabled", msg: "Signups not allowed for otp" },
  });
  await page.goto("/");

  await page.getByLabel("Email").fill("stranger@example.com");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();

  await expect(page.getByRole("alert")).toHaveText(
    "There's no account with that email. Ask a Royal Bully staff member to add you.",
  );
});

// Review 1 F3: with sign-up closed, Auth sends an account whose invite was never accepted through
// sign-up and refuses it, so the page points to the invite rather than saying there's no account.
test("a link asked for an invite never accepted points to the invite", async ({ page }) => {
  await signedOut(page, {
    status: 422,
    json: {
      code: 422,
      error_code: "signup_disabled",
      msg: "Signups not allowed for this instance",
    },
  });
  await page.goto("/");

  await page.getByLabel("Email").fill("new@example.com");
  await page.getByRole("button", { name: "Email me a sign-in link" }).click();

  await expect(page.getByRole("alert")).toHaveText(
    "That email has an invite that hasn't been accepted yet. Open the link in your invite email, or ask a Royal Bully staff member to send it again from the Staff page.",
  );
});

test("a link needs an email typed first", async ({ page }) => {
  const asked = await signedOut(page, { status: 200, json: {} });
  await page.goto("/");

  await page.getByRole("button", { name: "Email me a sign-in link" }).click();

  await expect(page.getByRole("alert")).toHaveText("Type your email first.");
  await expect.poll(() => asked.length).toBe(0);
});
