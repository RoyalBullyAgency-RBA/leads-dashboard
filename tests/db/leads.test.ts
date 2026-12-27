import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import type { Database, Json } from "@/database.types";
import { local, newUser } from "../support/database";
import { onTeam } from "../team";

it("limits evidence to this client's active contacts through period end and checks current staff", async () => {
  const { url, secretKey } = local();
  const admin = createClient<Database>(url, secretKey);
  const user = await newUser();
  const client = async (name: string) =>
    (await admin.from("clients").insert({ name }).select().single().throwOnError()).data.id;
  const workspace = await client("Lake");
  const other = await client("Hill");
  const companies = [workspace, workspace, other].map((client_id, i) => ({
    company_id: user.id + i,
    company_name: "Service " + i,
    client_id,
  }));
  await admin.from("callsling_companies").insert(companies).throwOnError();
  await admin
    .from("callsling_numbers")
    .insert({ tracking_number_id: user.id, company_id: user.id + "1", phone_number: "2545559999" })
    .throwOnError();
  const read = async () =>
    (
      await user.db
        .rpc("lead_page", {
          workspace,
          since_at: "2026-04-01",
          until_at: "2026-05-01",
          page_index: 0,
          show_all: true,
        })
        .throwOnError()
    ).data;
  expect(await read()).toBeNull();
  await onTeam(user.id, "Taylor", "member");
  async function event(kind: string, id: string, date: string, fields: Record<string, Json>) {
    const callsling_id = user.id + id;
    const payload = { ...fields, [kind + "_id"]: callsling_id };
    await admin
      .from("callsling_api_rows")
      .insert({
        kind,
        callsling_id,
        feed: "sync",
        read_at: date,
        payload,
        body: JSON.stringify(payload),
      })
      .throwOnError();
  }
  const inbound = {
    company_id: user.id + "0",
    sender_phone_number: "+1 254 555 0001",
    text_type: "Incoming",
    text_body: "Can you repair my AC?",
  };
  await event("text", "a", "2026-03-01", inbound);
  await event("call", "b", "2026-04-25", {
    tracking_number_id: user.id,
    direction: "outbound",
    caller_phone_number: "2545559999",
    tracking_phone_number: "2545550001",
  });
  await event("text", "c", "2026-04-24", {
    ...inbound,
    sender_phone_number: "2545550002",
    text_type: "Outgoing",
  });
  await event("text", "d", "2026-05-01", { ...inbound, sender_phone_number: "2545550002" });
  await event("text", "e", "2026-04-27", {
    ...inbound,
    company_id: user.id + "2",
    sender_phone_number: "2545550002",
  });
  for (const id of ["f", "g"])
    await event("call", id, "2026-04-22", {
      tracking_number_id: user.id,
      direction: "incoming",
      call_status: "missed",
      transcript: [{ speaker: "staff", text: "Do you need a repair?" }],
    });
  await event("text", "h", "2026-04-21", {
    ...inbound,
    sender_phone_number: "2545550003",
    text_body: "Question about my invoice",
  });
  await event("call", "i", "2026-04-20", {
    tracking_number_id: user.id,
    direction: "incoming",
    caller_phone_number: "2545550004",
    transcript: [{ speaker: "caller", text: "I need an estimate" }],
  });
  expect(await read()).toMatchObject({
    total: 6,
    count: 6,
    rows: [
      { contact: "2545550001", verdict: "Inquiry", outgoing: true, summary: inbound.text_body },
      { contact: "2545550002", verdict: "Unclear", summary: null },
      { verdict: "Unclear", status: "missed" },
      { verdict: "Unclear", status: "missed" },
      { verdict: "Other" },
      { verdict: "Inquiry", summary: "I need an estimate" },
    ],
  });
  const anchor = "call:" + user.id + "b";
  const history = async (client = workspace, person = "2545550001") =>
    (
      await user.db
        .rpc("contact_history", { workspace: client, person, anchor, until_at: "2026-05-01" })
        .throwOnError()
    ).data;
  expect(await history()).toMatchObject([
    { message_body: inbound.text_body },
    { event_id: anchor },
  ]);
  expect(await history(other)).toBeNull();
  expect(await history(workspace, "2545550002")).toBeNull();
  await admin.from("staff").delete().eq("user_id", user.id).throwOnError();
  expect(await read()).toBeNull();
  expect(await history()).toBeNull();
});
