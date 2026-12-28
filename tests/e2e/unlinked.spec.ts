import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { local } from "../support/database";
import { newTeammate } from "../team";
import { expect, test } from "./fixtures";
import { signIn } from "./steps";

test("I review unlinked companies and assign one to an existing client", async ({ page, shot }) => {
  const user = await newTeammate("Stefan", "owner");
  const { url, secretKey } = local();
  const db = createClient<Database>(url, secretKey);
  const id = "01234567-1234-4567-8123-012345678901";
  await db.from("clients").insert({ id, name: "Bluebonnet HVAC" }).throwOnError();
  await db
    .from("callsling_companies")
    .insert(
      ["BigSky Solar Installs", "BigSky Solar Service", "Bluebonnet Air"].map(
        (company_name, i) => ({
          company_name,
          company_id: String(i + 1),
          client_id: i === 2 ? id : null,
        }),
      ),
    )
    .throwOnError();
  await db
    .from("callsling_numbers")
    .insert({ company_id: "1", tracking_number_id: "1", phone_number: "5125550100" })
    .throwOnError();
  const payload = {
    call_id: "1",
    tracking_number_id: "1",
    direction: "incoming",
    caller_phone_number: "2545555991",
  };
  await db
    .from("callsling_api_rows")
    .insert({
      kind: "call",
      feed: "history",
      callsling_id: "1",
      payload,
      body: JSON.stringify(payload),
      read_at: "2026-12-09T12:00:00Z",
    })
    .throwOnError();
  const messages = ["Can you install panels?", "Please send a quote."];
  await db
    .from("callsling_api_rows")
    .insert(
      messages.map((text_body, index) => {
        const text = {
          text_id: String(index + 2),
          tracking_number_id: "1",
          text_type: "incoming",
          sender_phone_number: "2545555992",
          text_body,
        };
        return {
          kind: "text",
          feed: "history",
          callsling_id: text.text_id,
          payload: text,
          body: JSON.stringify(text),
          read_at: "2026-12-09T12:0" + index + ":00Z",
        };
      }),
    )
    .throwOnError();
  await page.goto("/clients");
  await signIn(page, user);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await expect(button("Unlinked companies (2)")).toBeEnabled();
  let reads = 0;
  const outside: string[] = [];
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      outside.push(url.hostname);
      await route.abort();
      return;
    }
    if (url.pathname.includes("/_serverFn/") && route.request().method() === "GET") reads++;
    await route.continue();
  });
  await button("Unlinked companies (2)").click();
  await expect(page.getByText("(512) 555-0100 · 1 call · 2 texts")).toBeVisible();
  expect(reads).toBe(1);
  await button("Clients").click();
  await button("Unlinked companies (2)").click();
  await expect(button("Link to client")).toHaveCount(2);
  expect(reads).toBe(2);
  await shot("unlinked");
  const link = button("Link to client").first();
  await link.click();
  const required = page.getByRole("checkbox", { name: /Installs/ });
  await expect(required).toBeChecked();
  await expect(required).toHaveAccessibleName(/1 call · 2 texts/);
  await shot("assign");
  await button("Cancel").click();
  await link.click();
  const extra = page.getByRole("checkbox", { name: /Service/ });
  await extra.check();
  await page.getByRole("dialog").getByRole("combobox").selectOption(id);
  await expect(extra).not.toBeChecked();
  await expect(page.getByRole("checkbox", { name: /Bluebonnet Air/ })).toBeChecked();
  const save = button("Link and open workspace");
  await required.uncheck();
  await expect(save).toBeDisabled();
  await required.check();
  expect(reads).toBe(2);
  await save.click();
  const main = page.getByRole("main");
  await expect(page).toHaveURL(new RegExp(id + "/overview"));
  await expect(main).toContainText(/1 calls? including repeats/);
  await shot("assigned");
  await page.getByRole("link", { name: "Leads", exact: true }).click();
  await page.getByRole("link", { name: /5992/ }).click();
  const history = page.getByRole("complementary", { name: "Contact history" });
  for (const message of messages) await expect(history).toContainText(message);
  await shot("assigned-texts");
  await page.getByRole("link", { name: "Agency", exact: true }).click();
  await page.getByRole("link", { name: "Clients", exact: true }).click();
  await expect(main).toContainText("2 linked · BigSky Solar Installs, Bluebonnet Air");
  await button("Unlinked companies (1)").click();
  await link.click();
  await page.getByLabel("Business name").fill("Service");
  const other = await newTeammate("Kim", "admin");
  const rival = createClient<Database>(url, local().publishableKey);
  await rival.auth
    .signInWithPassword({ email: other.email, password: other.password })
    .then(({ error }) => {
      if (error) throw error;
    });
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let writes = 0;
  await page.route("**/_serverFn/**", async (route) => {
    if (route.request().method() === "POST") {
      writes++;
      await held;
    }
    await route.fallback();
  });
  const create = button("Create and open workspace");
  await create.click();
  await expect(page.getByText("Creating client…")).toBeVisible();
  await expect(create).toBeDisabled();
  await expect(button("Cancel")).toBeDisabled();
  const winner = await rival
    .rpc("change_links", { workspace: id, additions: [{ company: "2", version: 0 }], removals: [] })
    .throwOnError();
  release();
  expect(winner.data).toBe("saved");
  await expect(page.getByRole("alert")).toContainText("Company links changed");
  await expect(extra).toBeDisabled();
  await expect(create).toBeDisabled();
  expect(writes).toBe(1);
  await shot("conflict");
  await button("Cancel").click();
  await expect(main).toContainText("No unlinked companies");
  await button("Clients").click();
  await expect(main).toContainText("3 linked");
  await expect(main.getByRole("link", { name: /No linked companies/ })).toHaveCount(0);
  expect(outside).toEqual([]);
  await button("Unlinked companies (0)").click();
  await expect(main).toContainText("No unlinked companies");
  await shot("all-linked");
});
