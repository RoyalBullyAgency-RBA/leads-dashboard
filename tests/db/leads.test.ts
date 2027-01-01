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
      { contact: "2545550001", verdict: "Unclear", outgoing: true, evidence_id: null },
      { contact: "2545550002", verdict: "Unclear", summary: null },
      { verdict: "Unclear", status: "missed" },
      { verdict: "Unclear", status: "missed" },
      { verdict: "Other" },
      { verdict: "Inquiry", summary: "I need an estimate" },
    ],
  });
  const metrics = async () =>
    (
      await user.db
        .rpc("client_overview", {
          workspace,
          since_at: "2026-04-01",
          until_at: "2026-05-01",
          prior_start: "2026-03-01",
          prior_end: "2026-04-01",
        })
        .throwOnError()
    ).data;
  const agency = async () =>
    (
      await user.db
        .rpc("agency_overview", {
          since_at: "2026-04-01",
          until_at: "2026-05-01",
          prior_start: "2026-03-01",
          prior_end: "2026-04-01",
        })
        .throwOnError()
    ).data;
  const cards = await agency();
  expect(
    Array.isArray(cards) &&
      cards.find((row) => row && typeof row === "object" && "id" in row && row["id"] === workspace),
  ).toMatchObject({
    metrics: { current: { total: 6, inquiries: 1, calls: 4 }, previous: { total: 1, calls: 0 } },
  });
  expect(await metrics()).toMatchObject({
    current: {
      total: 6,
      inquiries: 1,
      unclear: 4,
      other: 1,
      spam: 0,
      calls: 4,
      lines: [{ line: "2545559999", count: 1 }],
    },
    previous: { total: 1, calls: 0 },
  });
  const empty = await client("Unlinked");
  async function snapshot(id: string, start: string, end: string) {
    return (
      await user.db
        .rpc("client_overview", { workspace: id, since_at: start, until_at: end })
        .throwOnError()
    ).data;
  }
  expect(await snapshot(empty, "2026-01-01", "2026-02-01")).toMatchObject({
    linked: false,
    current: { total: 0, coverage: "absent" },
  });
  expect(await snapshot(workspace, "2026-03-02", "2026-03-05")).toMatchObject({
    linked: true,
    current: { total: 0, coverage: "full" },
  });
  expect(await snapshot(workspace, "2026-04-22", "2026-04-23")).toMatchObject({
    current: { calls: 2, total: 2, inquiries: 0 },
  });
  expect(await snapshot(workspace, "2026-02-01", "2026-03-02")).toMatchObject({
    current: { coverage: "partial" },
  });
  // Earlier activity and a later administrative message cannot change the dated request.
  await event("text", "area", "2026-04-26", { ...inbound, text_body: "Do you work in my area?" });
  await event("text", "next", "2026-04-27", { ...inbound, text_body: "Can you repair my sink?" });
  await event("text", "invoice", "2026-04-28", {
    ...inbound,
    text_body: "Question about my invoice",
  });
  expect(await metrics()).toMatchObject({ current: { inquiries: 2 } });
  const updated = await agency();
  expect(
    Array.isArray(updated) &&
      updated.find(
        (row) => row && typeof row === "object" && "id" in row && row["id"] === workspace,
      ),
  ).toMatchObject({ metrics: { current: { inquiries: 2 } } });
  const page = await read();
  const rows = page && typeof page === "object" && "rows" in page && page["rows"];
  expect(
    Array.isArray(rows) &&
      rows.find(
        (row) =>
          row &&
          typeof row === "object" &&
          "event_id" in row &&
          row["event_id"] === "text:" + user.id + "invoice",
      ),
  ).toMatchObject({ evidence_id: "text:" + user.id + "area", verdict: "Inquiry" });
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
    { message_body: "Do you work in my area?" },
    { message_body: "Can you repair my sink?" },
    { message_body: "Question about my invoice" },
  ]);
  expect(await history(other)).toBeNull();
  expect(await history(workspace, "2545550002")).toBeNull();
  await admin.from("staff").delete().eq("user_id", user.id).throwOnError();
  expect(await read()).toBeNull();
  expect(await history()).toBeNull();
  expect(await metrics()).toBeNull();
  expect(await agency()).toEqual([]);
});
