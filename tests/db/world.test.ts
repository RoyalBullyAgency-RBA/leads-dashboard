// Each journey starts from the rows this run's database started with (scripts/stack.ts,
// world.restore()), so what a screen lists is what that journey made. This shows the restore on
// the run's own database, the one its start named.
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";

import { Failed, startOver } from "../../scripts/stack.ts";
import { local, newUser } from "../support/database";

describe("startOver", () => {
  it("takes away a user made since the run's database started", async () => {
    const user = await newUser();
    const { url, secretKey } = local();
    const admin = createClient(url, secretKey, { auth: { persistSession: false } });
    expect((await admin.auth.admin.getUserById(user.id)).data.user?.id).toBe(user.id);

    startOver(process.env["LOCAL_SUPABASE_STACK"]);

    const after = await admin.auth.admin.getUserById(user.id);
    expect(after.data.user).toBeNull();
  });

  it("puts back no database but the one this run's start named", () => {
    expect(() => startOver(undefined)).toThrow(Failed);
    expect(() => startOver("leads-dashboard-check-a1b2c3")).toThrow(/not a stack's whole ID/);
  });
});
