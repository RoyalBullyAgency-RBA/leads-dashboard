import { createClient } from "@supabase/supabase-js";
import { expect, it } from "vitest";
import type { Database, Json } from "@/database.types";
import { local, newUser } from "../support/database";
import { onTeam } from "../team";

it.each([
  [
    "I need help with an estimate sent to me three days ago.",
    "I need an estimate sent to me before noon.",
  ],
  [
    "Please confirm my appointment to repair my AC.",
    "Please resend my invoice and give me a new quote.",
  ],
  ["Please move my appointment for service.", "I need a quote for a new AC, not a repair."],
  ["I need help with a quote sent to my office earlier.", "Can you book an appointment?"],
  ["Please resend my estimate.", "I need help with the quote. Can you book an appointment?"],
  ["Please resend my quote.", "Can I get a quote sent to me earlier than Friday?"],
  ["Please resend my invoice.", "I need a quote sent to my office last thing today."],
  ["Please resend my estimate.", "I am an existing customer. Can you repair my AC?"],
  ["Please resend my estimate.", "Please send a new estimate for my existing appointment."],
  [
    "I need help with a quote sent to me last week.",
    "Can I get a quote for a new roof sent to my email?",
  ],
  [
    "Can you send me a copy of the quote you already gave me for completed work?",
    "Can you send me a quote for a new installation?",
  ],
  ["Please resend my estimate.", "Please give me a new estimate."],
])(
  "separates existing business (%s) from new appointment and quote requests",
  async (followup, request) => {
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
      .insert({
        tracking_number_id: user.id,
        company_id: user.id + "1",
        phone_number: "2545559999",
      })
      .throwOnError();
    const read = async (showAll = true) =>
      (
        await user.db
          .rpc("lead_page", {
            workspace,
            since_at: "2026-04-01",
            until_at: "2026-05-01",
            page_index: 0,
            show_all: showAll,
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
    await event("text", "first", "2026-04-10", {
      ...inbound,
      text_body: "Please confirm my appointment for tomorrow.",
    });
    await event("text", "second", "2026-04-11", {
      ...inbound,
      sender_phone_number: "2545550002",
      text_body: followup,
    });
    expect(await read()).toMatchObject({ rows: [{ verdict: "Other" }, { verdict: "Other" }] });

    await event("text", "booking", "2026-04-12", {
      ...inbound,
      sender_phone_number: "2545550003",
      text_body: "Please book an appointment for tomorrow.",
    });
    await event("text", "quote", "2026-04-13", {
      ...inbound,
      sender_phone_number: "2545550004",
      text_body: request,
    });
    expect(await read(false)).toMatchObject({
      total: 4,
      count: 2,
      rows: [{ verdict: "Inquiry" }, { verdict: "Inquiry" }],
    });
  },
);
