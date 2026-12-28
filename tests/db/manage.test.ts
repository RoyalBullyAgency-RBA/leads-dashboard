import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/database.types";
import { it, expect } from "vitest";
import { local, newUser } from "../support/database";
import { onTeam } from "../team";

it("checks ownership, current role and versions before changing any links", async () => {
  const { url, secretKey } = local();
  const admin = createClient<Database>(url, secretKey);
  const { id, db } = await newUser();
  await onTeam(id, "Sam", "owner");
  const workspace = id;
  const other = (await admin.from("clients").insert({ name: id }).select().single().throwOnError())
    .data.id;
  await admin.from("clients").insert({ id, name: "Historical" }).throwOnError();
  await admin
    .from("callsling_companies")
    .insert(
      [id, null, other].map((client_id, i) => ({
        company_id: id + i,
        company_name: "Same",
        client_id,
      })),
    )
    .throwOnError();
  await admin
    .from("callsling_numbers")
    .insert({ tracking_number_id: id, company_id: id + "0", phone_number: "2545559999" })
    .throwOnError();
  const person = "2545555800";
  const payload = {
    call_id: id,
    tracking_number_id: id,
    caller_phone_number: person,
    direction: "inbound",
  };
  await admin
    .from("callsling_api_rows")
    .insert({
      kind: "call",
      feed: "history",
      callsling_id: id,
      payload,
      body: JSON.stringify(payload),
      read_at: "2024-01-05T12:00:00Z",
    })
    .throwOnError();
  await admin
    .from("callsling_recordings")
    .insert({
      call_id: id,
      recording_url: "https://example.invalid/audio",
      stored_at: "2024-01-06",
    })
    .throwOnError();
  const period = { workspace, since_at: "2024-01-01", until_at: "2024-02-01" };
  async function verify(linked: boolean) {
    const overview = (await db.rpc("client_overview", period).throwOnError()).data;
    expect(overview).toMatchObject({ current: { calls: linked ? 1 : 0 } });
    const anchor = "call:" + id;
    const history = (
      await db
        .rpc("contact_history", { workspace, anchor, person, until_at: period.until_at })
        .throwOnError()
    ).data;
    if (linked) expect(history).toMatchObject([{ event_id: anchor }]);
    else expect(history).toBeNull();
    const recordings = (
      await db
        .rpc("lead_page", {
          ...period,
          page_index: 0,
          show_all: true,
          activity_filter: "Recordings",
        })
        .throwOnError()
    ).data;
    expect(JSON.stringify(recordings).includes(person)).toBe(linked);
    expect(
      (
        await admin
          .from("callsling_recordings")
          .select("recording_url")
          .eq("call_id", id)
          .single()
          .throwOnError()
      ).data.recording_url,
    ).toBe("https://example.invalid/audio");
  }
  const claim = (i: number, version = 0) => ({ company: id + i, version });
  const save = async (
    additions: ReturnType<typeof claim>[],
    removals: ReturnType<typeof claim>[],
  ) => (await db.rpc("change_links", { workspace, additions, removals }).throwOnError()).data;
  expect(await save([claim(2)], [claim(0)])).toBe("stale");
  expect(await save([claim(1)], [claim(2)])).toBe("stale");
  expect(await save([claim(1)], [])).toBe("saved");
  expect(await save([claim(1)], [claim(0)])).toBe("stale");
  await verify(true);
  expect(await save([], [claim(0)])).toBe("saved");
  await verify(false);
  expect(await save([claim(0, 1)], [])).toBe("saved");
  expect(await save([], [claim(0)])).toBe("stale");
  await verify(true);
  const audit = async () =>
    (await db.from("link_changes").select("actor,added,removed").eq("workspace", id).throwOnError())
      .data;
  expect(await audit()).toHaveLength(3);
  expect(await audit()).toContainEqual({ actor: id, added: [], removed: [id + "0"] });
  await admin
    .from("callsling_companies")
    .insert({ company_id: id + "3", company_name: "Free" })
    .throwOnError();
  const results = await Promise.all(
    [workspace, other].map(
      async (target) =>
        (
          await db
            .rpc("change_links", { workspace: target, additions: [claim(3)], removals: [] })
            .throwOnError()
        ).data,
    ),
  );
  expect(results.sort()).toEqual(["saved", "stale"]);
  await admin
    .from("teammates")
    .update({ role: "member", version: 2 })
    .eq("user_id", id)
    .throwOnError();
  expect(await save([], [claim(0, 2)])).toBe("denied");
  expect(await audit()).toEqual([]);
});
