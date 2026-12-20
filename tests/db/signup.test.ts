import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { expect, it } from "vitest";

import { local } from "../support/database";

it("refuses public signup without an invitation", async () => {
  const { url, publishableKey } = local();
  const client = createClient(url, publishableKey, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signUp({
    email: `${randomUUID()}@test.local`,
    password: randomUUID(),
  });
  expect(error?.code).toBe("signup_disabled");
  expect(data.user).toBeNull();
  expect(data.session).toBeNull();
});
