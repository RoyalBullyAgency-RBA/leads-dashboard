import { describe, expect, it } from "vitest";
import {
  directionOf,
  FEED_LABEL,
  feedCounts,
  feedsOf,
  formatCentral,
  toMessages,
  wallTimeIn,
} from "@/lib/messages";
import {
  apiCallPayload,
  apiTextPayload,
  apiRow,
  callPayload,
  delivery,
  numberAndCampaign,
  textPayload,
} from "./fixtures/deliveries";
import callReads from "./fixtures/call-reads.json";

describe("toMessages", () => {
  it("reads a call delivery into a Message", () => {
    const { messages, unread } = toMessages([delivery("d1", callPayload())]);

    expect(unread).toEqual([]);
    expect(messages).toHaveLength(1);
    expect(messages[0]!).toMatchObject({
      key: "call:111",
      channel: "call",
      direction: "Outbound",
      callerNumber: "+15550000001",
      trackingNumber: "+15550000002",
      trackingNumberId: "222",
      status: "completed",
      durationSec: null,
      recordingUrl: "https://callsling.com/recording-111",
      company: { id: "1", name: "RoyalBully Agency" },
      campaign: { id: "10", name: "RoyalBully Agency" },
      shown: { recordId: "d1", feed: "webhook" },
    });
    expect(messages[0]!.at.toISOString()).toBe("2026-10-17T16:31:18.000Z");
  });

  it("lists every field CallSling sent, nested ones included", () => {
    const message = toMessages([delivery("d1", callPayload())]).messages[0]!;

    expect(message.shown.fields).toContainEqual(["event", "user.call"]);
    expect(message.shown.fields).toContainEqual(["call.call_duration", null]);
    expect(message.shown.fields).toContainEqual(["call.company.company_name", "RoyalBully Agency"]);
    expect(message.shown.fields).toHaveLength(18);
  });

  it("shows a call CallSling sent more than once only once, as its latest delivery", () => {
    const { messages } = toMessages([
      delivery("first", callPayload({ call_status: "in-progress" }), "2026-10-17T16:31:19Z"),
      delivery("later", callPayload({ call_duration: 42 }, 1792254700), "2026-10-17T16:31:40Z"),
    ]);

    expect(messages).toHaveLength(1);
    expect(messages[0]!).toMatchObject({
      shown: { recordId: "later", feed: "webhook" },
      durationSec: 42,
      status: "completed",
    });
    expect(messages[0]!.others).toEqual([
      expect.objectContaining({ recordId: "first", feed: "webhook" }),
    ]);
    expect(messages[0]!.others[0]!.fields).toContainEqual(["call.call_status", "in-progress"]);
  });

  it("picks the later delivery when two arrive in the same millisecond", () => {
    const { messages } = toMessages([
      delivery("later", callPayload({ call_status: "completed" }), "2026-10-17T16:31:19.123900Z"),
      delivery("first", callPayload({ call_status: "ringing" }), "2026-10-17T16:31:19.123100Z"),
    ]);

    expect(messages[0]!.shown.recordId).toBe("later");
  });

  it("falls back to when the delivery arrived for a timestamp a date can't hold", () => {
    const message = toMessages([delivery("d1", callPayload({}, 1e20))]).messages[0]!;

    expect(message.at.toISOString()).toBe("2026-10-17T16:31:19.000Z");
  });

  it("leaves the length blank for an empty duration", () => {
    const message = toMessages([delivery("d1", callPayload({ call_duration: " " }))]).messages[0]!;

    expect(message.durationSec).toBeNull();
  });

  it("lists an empty object CallSling sent as a field", () => {
    const message = toMessages([delivery("d1", callPayload({ extra: {} }))]).messages[0]!;

    expect(message.shown.fields).toContainEqual(["call.extra", {}]);
  });

  it("puts the newest Messages first", () => {
    const { messages } = toMessages([
      delivery("old", callPayload({ call_id: 1 }, 1792000000)),
      delivery("new", callPayload({ call_id: 2 }, 1792300000)),
    ]);

    expect(messages.map((m) => m.shown.recordId)).toEqual(["new", "old"]);
  });

  it("keeps a delivery it can't read as a Message, marked, instead of dropping it", () => {
    const { messages, unread } = toMessages([
      delivery("text", { event: "user.sms", timestamp: 1792254678, sms: { body: "hi" } }),
      delivery("junk", null),
      delivery("call", callPayload()),
    ]);

    expect(messages.map((m) => m.shown.recordId)).toEqual(["call"]);
    expect(unread).toEqual([
      expect.objectContaining({ deliveryId: "text", event: "user.sms", reason: "Not a call" }),
      expect.objectContaining({ deliveryId: "junk", event: null, reason: "Not JSON" }),
    ]);
    expect(unread[0]!.fields).toContainEqual(["sms.body", "hi"]);
  });

  it("keeps a call missing its company or campaign as unread", () => {
    const { messages, unread } = toMessages([delivery("d1", callPayload({ company: null }))]);

    expect(messages).toEqual([]);
    expect(unread[0]!.reason).toBe("No company or campaign");
  });

  it("reads a duration CallSling sends as text", () => {
    const message = toMessages([delivery("d1", callPayload({ call_duration: "75" }))]).messages[0]!;

    expect(message.durationSec).toBe(75);
  });
});

describe("formatCentral", () => {
  it("shows a time in Central", () => {
    expect(formatCentral(new Date("2026-10-17T16:31:18Z"))).toBe("Oct 17, 11:31 AM");
  });
});

describe("toMessages from deliveries and API rows together (#68)", () => {
  it("reads an API call into a Message, at its call_date in its campaign's time zone", () => {
    const { messages, unread } = toMessages(
      [],
      [
        ...numberAndCampaign("222", "10", "US/Central"),
        apiRow("a1", "call", apiCallPayload({ call_date: "2026-01-19 12:57:24" })),
      ],
    );

    expect(unread).toEqual([]);
    expect(messages).toHaveLength(1);
    expect(messages[0]!).toMatchObject({
      key: "call:111",
      channel: "call",
      direction: null,
      callerNumber: "+15550000001",
      trackingNumber: "+15550000002",
      trackingNumberId: "222",
      status: "Missed",
      durationSec: 25,
      recordingUrl: null,
      company: null,
      campaign: { id: "10", name: "Campaign 10" },
      shown: { recordId: "a1", feed: "history" },
      others: [],
    });
    // Winter: Central standard time, six hours behind UTC.
    expect(messages[0]!.at.toISOString()).toBe("2026-01-19T18:57:24.000Z");
    expect(messages[0]!.shown.fields).toContainEqual(["caller_city", "Dallas"]);
  });

  it("reads call_date in an Eastern campaign's zone, and in Central for an unknown campaign", () => {
    const eastern = toMessages(
      [],
      [
        ...numberAndCampaign("222", "10", "America/New_York"),
        apiRow("a1", "call", apiCallPayload()),
      ],
    ).messages[0]!;
    const unknown = toMessages([], [apiRow("a1", "call", apiCallPayload())]).messages[0]!;

    expect(eastern.at.toISOString()).toBe("2026-10-17T15:30:44.000Z");
    expect(unknown.at.toISOString()).toBe("2026-10-17T16:30:44.000Z");
    expect(unknown.campaign).toBeNull();
  });

  it("shows a call once, as the API has it, with the webhook's delivery kept and labelled", () => {
    // CallSling's webhook said completed, 25 s; its API and portal say Missed, 0 s (#24).
    const { messages } = toMessages(
      [delivery("d1", callPayload({ call_status: "completed", call_duration: 25 }))],
      [
        ...numberAndCampaign("222", "10", "US/Central"),
        apiRow(
          "a1",
          "call",
          apiCallPayload({ call_duration: 0, call_date: "2026-10-17 11:30:53" }),
        ),
      ],
    );

    expect(messages).toHaveLength(1);
    expect(messages[0]!).toMatchObject({
      status: "Missed",
      durationSec: 0,
      // What the API row doesn't name comes from the delivery.
      direction: "Outbound",
      company: { id: "1", name: "RoyalBully Agency" },
      shown: { recordId: "a1", feed: "history" },
      others: [expect.objectContaining({ recordId: "d1", feed: "webhook" })],
    });
    // The webhook's timestamp is exact, so it stays the call's time.
    expect(messages[0]!.at.toISOString()).toBe("2026-10-17T16:31:18.000Z");
    expect(messages[0]!.others[0]!.fields).toContainEqual(["call.call_status", "completed"]);
    expect(feedsOf(messages[0]!)).toEqual(["webhook", "history"]);
  });

  it("shows the newest API read, keeping every older one", () => {
    const { messages } = toMessages(
      [],
      [
        apiRow("old", "call", apiCallPayload({ call_status: "" }), {
          readAt: "2026-10-20T18:08:49Z",
        }),
        apiRow("new", "call", apiCallPayload({ recording_url: "https://callsling.com/r-111" }), {
          feed: "sync",
          readAt: "2026-10-22T09:15:00Z",
        }),
      ],
    );

    expect(messages).toHaveLength(1);
    expect(messages[0]!.shown).toMatchObject({ recordId: "new", feed: "sync" });
    expect(messages[0]!.recordingUrl).toBe("https://callsling.com/r-111");
    expect(messages[0]!.others.map((v) => [v.recordId, v.feed])).toEqual([["old", "history"]]);
  });

  it("of two versions read at once, shows the one stored last", () => {
    const readAt = "2026-10-20T18:08:49Z";
    const { messages } = toMessages(
      [],
      [
        apiRow("second", "call", apiCallPayload({ call_status: "completed" }), {
          readAt,
          storedAt: "2026-10-22T12:00:01Z",
        }),
        apiRow("first", "call", apiCallPayload(), { readAt, storedAt: "2026-10-22T12:00:00Z" }),
      ],
    );

    expect(messages[0]!.shown.recordId).toBe("second");
  });

  it("finds an API call's company through its tracking number", () => {
    const { messages } = toMessages([], [apiRow("a1", "call", apiCallPayload())], {
      companyOfNumber: (id) => (id === "222" ? { id: "42140", name: "Anderson Plumbing" } : null),
      company: (id) => ({ id, name: `Company ${id}` }),
    });

    expect(messages[0]!.company).toEqual({ id: "42140", name: "Anderson Plumbing" });
  });

  it("keeps tracking numbers and campaigns out of the Messages", () => {
    const { messages, unread } = toMessages([], numberAndCampaign("222", "10", "US/Central"));

    expect(messages).toEqual([]);
    expect(unread).toEqual([]);
  });

  it("reads an API text into a text Message, at its text_date in its campaign's time zone (#70)", () => {
    const { messages, unread } = toMessages(
      [],
      [
        ...numberAndCampaign("222", "10", "America/New_York"),
        apiRow("t1", "text", apiTextPayload()),
      ],
    );

    expect(unread).toEqual([]);
    expect(messages).toHaveLength(1);
    expect(messages[0]!).toMatchObject({
      key: "text:4727866",
      channel: "text",
      direction: "Incoming",
      callerNumber: "+15550000001",
      trackingNumber: "+15550000002",
      trackingNumberId: "222",
      body: "Do you do roof inspections?",
      status: null,
      durationSec: null,
      recordingUrl: null,
      campaign: { id: "10", name: "Campaign 10" },
      shown: { recordId: "t1", feed: "history" },
      others: [],
    });
    expect(messages[0]!.at.toISOString()).toBe("2026-10-19T13:05:00.000Z");
    expect(messages[0]!.shown.fields).toContainEqual(["sender_city", "Dallas"]);
  });

  it("shows a text read twice once, as its newest read", () => {
    const { messages } = toMessages(
      [],
      [
        apiRow("t1", "text", apiTextPayload({ text_body: "Hi" })),
        apiRow("t2", "text", apiTextPayload({ text_body: "Hi there" }), {
          feed: "sync",
          readAt: "2026-10-22T12:00:00Z",
        }),
      ],
    );

    expect(messages).toHaveLength(1);
    expect(messages[0]!.body).toBe("Hi there");
    expect(messages[0]!.others.map((v) => v.recordId)).toEqual(["t1"]);
  });

  it("keeps a text and a call with the same CallSling ID apart", () => {
    const { messages } = toMessages(
      [],
      [
        apiRow("a1", "call", apiCallPayload({ call_id: 7 })),
        apiRow("t1", "text", apiTextPayload({ text_id: 7 })),
      ],
    );

    expect(messages.map((m) => m.key).sort()).toEqual(["call:7", "text:7"]);
  });

  it("finds a text's company through its tracking number, else by its own company_id", () => {
    const lookups = {
      companyOfNumber: (id: string) =>
        id === "222" ? { id: "42140", name: "Anderson Plumbing" } : null,
      company: (id: string) => ({ id, name: `Company ${id}` }),
    };
    const { messages } = toMessages(
      [],
      [
        apiRow("t1", "text", apiTextPayload({ text_id: 1, company_id: "99" })),
        apiRow(
          "t2",
          "text",
          apiTextPayload({ text_id: 2, tracking_number_id: 333, company_id: "99" }),
        ),
        apiRow(
          "t3",
          "text",
          apiTextPayload({ text_id: 3, tracking_number_id: 333, company_id: "0" }),
        ),
      ],
      lookups,
    );
    const companyOf = (key: string) => messages.find((m) => m.key === key)!.company;

    expect(companyOf("text:1")).toEqual({ id: "42140", name: "Anderson Plumbing" });
    expect(companyOf("text:2")).toEqual({ id: "99", name: "Company 99" });
    // CallSling's company 0 is none: the text waits in Unassigned.
    expect(companyOf("text:3")).toBeNull();
  });

  it("lists an API text row it can't read as unread", () => {
    const { messages, unread } = toMessages([], [apiRow("t1", "text", { text_body: "Hi" })]);

    expect(messages).toEqual([]);
    expect(unread.map((u) => [u.deliveryId, u.event, u.reason])).toEqual([
      ["t1", "API text", "No text id"],
    ]);
  });

  it("lists an API call row it can't read as unread, instead of dropping it", () => {
    const { messages, unread } = toMessages(
      [],
      [apiRow("no-id", "call", { call_status: "completed" }), apiRow("junk", "call", "just text")],
    );

    expect(messages).toEqual([]);
    expect(unread.map((u) => [u.deliveryId, u.event, u.reason])).toEqual(
      expect.arrayContaining([
        ["no-id", "API call", "No call id"],
        ["junk", "API call", "Not a call"],
      ]),
    );
  });

  it("counts a Client's calls per feed, a call in two feeds in both", () => {
    const { messages } = toMessages(
      [delivery("d1", callPayload()), delivery("d2", callPayload({ call_id: 112 }))],
      [
        apiRow("a1", "call", apiCallPayload()),
        apiRow("a3", "call", apiCallPayload({ call_id: 113 }), { feed: "sync" }),
      ],
    );

    expect(feedCounts(messages)).toEqual({
      webhook: { calls: 2, texts: 0 },
      history: { calls: 1, texts: 0 },
      sync: { calls: 1, texts: 0 },
      "oak-point-copy": { calls: 0, texts: 0 },
    });
  });

  it("counts texts per feed apart from calls (#70)", () => {
    const { messages } = toMessages(
      [],
      [
        apiRow("a1", "call", apiCallPayload()),
        apiRow("t1", "text", apiTextPayload({ text_id: 1 })),
        apiRow("t2", "text", apiTextPayload({ text_id: 2 }), { feed: "sync" }),
        apiRow("t3", "text", apiTextPayload({ text_id: 2 }), { feed: "history" }),
      ],
    );

    expect(feedCounts(messages)).toEqual({
      webhook: { calls: 0, texts: 0 },
      history: { calls: 1, texts: 2 },
      sync: { calls: 0, texts: 1 },
      "oak-point-copy": { calls: 0, texts: 0 },
    });
  });

  // #225: reports.royalbully.com kept Oak Point's calls as jsonb, so the copy's rows come with
  // their keys in jsonb's order (shortest first), not CallSling's. Read the same as the history's.
  it("reads a call from the Oak Point copy as the history's, and counts it under its own feed", () => {
    const call = apiCallPayload({ call_id: 114, call_date: "2025-01-05 07:39:26" });
    const jsonbOrder = Object.fromEntries(
      Object.entries(call).sort(([a], [b]) => a.length - b.length || a.localeCompare(b)),
    );
    const { messages, unread } = toMessages(
      [],
      [
        apiRow("h1", "call", call),
        apiRow("o1", "call", jsonbOrder, {
          feed: "oak-point-copy",
          readAt: "2025-12-02T13:28:39Z",
        }),
      ],
    );

    expect(unread).toEqual([]);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      callerNumber: "+15550000001",
      status: "Missed",
      durationSec: 25,
      at: new Date("2025-01-05T13:39:26.000Z"),
      shown: { recordId: "h1", feed: "history" },
      others: [expect.objectContaining({ recordId: "o1", feed: "oak-point-copy" })],
    });
    expect(feedCounts(messages)).toMatchObject({
      history: { calls: 1, texts: 0 },
      "oak-point-copy": { calls: 1, texts: 0 },
    });
    expect(FEED_LABEL["oak-point-copy"]).toBe(
      "CallSling's API, Oak Point copy from reports.royalbully.com",
    );
  });
});

describe("which calls the app reads as a Message (review 2 of #239, F4)", () => {
  // The same cases are run through the SQL that store_new_callsling_calls holds calls by
  // (scripts/check-migrations.mjs), so a held call is one the app shows.
  it.each(callReads.deliveries)("a delivery with $case", ({ payload, callId }) => {
    const { messages, unread } = toMessages([delivery("d1", payload)]);
    expect(messages.map((m) => m.key)).toEqual(callId ? [`call:${callId}`] : []);
    expect(unread).toHaveLength(callId ? 0 : 1);
  });

  it.each(callReads.apiCalls)("an API call with $case", ({ payload, callId }) => {
    const { messages, unread } = toMessages([], [apiRow("a1", "call", payload)]);
    expect(messages.map((m) => m.key)).toEqual(callId ? [`call:${callId}`] : []);
    expect(unread).toHaveLength(callId ? 0 : 1);
  });

  it("shows one Message for a readable delivery and a copy row of the same call", () => {
    const { messages, unread } = toMessages(
      [delivery("d1", callPayload())],
      [apiRow("o1", "call", apiCallPayload(), { feed: "oak-point-copy" })],
    );
    expect(unread).toEqual([]);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      key: "call:111",
      shown: { recordId: "o1", feed: "oak-point-copy" },
      others: [expect.objectContaining({ recordId: "d1", feed: "webhook" })],
    });
  });

  it("shows the copy row's Message when the delivery of the same call can't be read", () => {
    const unreadable = callPayload();
    delete (unreadable.call as Record<string, unknown>)["company"];
    const { messages, unread } = toMessages(
      [delivery("d1", unreadable)],
      [apiRow("o1", "call", apiCallPayload(), { feed: "oak-point-copy" })],
    );
    expect(unread).toHaveLength(1);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({ key: "call:111", shown: { recordId: "o1" }, others: [] });
  });
});

describe("direction and the webhook's texts (#174)", () => {
  it.each([
    ["Outbound", "outbound"],
    ["outbound", "outbound"],
    ["OUTBOUND", "outbound"],
    ["Incoming", "inbound"],
    [null, "inbound"],
  ] as const)("reads a delivery's direction %s as %s", (direction, expected) => {
    const message = toMessages([delivery("d1", callPayload({ direction }))]).messages[0]!;

    expect(directionOf(message)).toBe(expected);
  });

  it("reads an API call row, which names no direction, as inbound", () => {
    const message = toMessages([], [apiRow("r1", "call", apiCallPayload())]).messages[0]!;

    expect(message.direction).toBeNull();
    expect(directionOf(message)).toBe("inbound");
  });

  it("reads a webhook text into a text Message, its company through its tracking number", () => {
    const { messages, unread } = toMessages(
      [delivery("d1", textPayload({ direction: "outbound" }))],
      [],
      {
        companyOfNumber: (id) => (id === "222" ? { id: "1", name: "RoyalBully Agency" } : null),
        company: (id) => ({ id, name: `Company ${id}` }),
      },
    );

    expect(unread).toEqual([]);
    expect(messages[0]!).toMatchObject({
      key: "text:4727866",
      channel: "text",
      direction: "outbound",
      callerNumber: "+15550000001",
      trackingNumber: "+15550000002",
      trackingNumberId: "222",
      body: "Can you come look at my roof?",
      company: { id: "1", name: "RoyalBully Agency" },
      shown: { recordId: "d1", feed: "webhook" },
    });
    expect(messages[0]!.at.toISOString()).toBe("2026-10-31T00:23:55.000Z");
    expect(directionOf(messages[0]!)).toBe("outbound");
  });

  it("shows a text the webhook and the API both have once, by the webhook's direction", () => {
    const { messages } = toMessages(
      [delivery("d1", textPayload({ direction: "outbound" }))],
      [apiRow("r1", "text", apiTextPayload())],
    );

    expect(messages).toHaveLength(1);
    expect(messages[0]!).toMatchObject({ key: "text:4727866", shown: { feed: "history" } });
    expect(directionOf(messages[0]!)).toBe("outbound");
  });

  it("keeps a webhook text with no id as unread", () => {
    const { messages, unread } = toMessages([
      delivery("d1", textPayload({ sms_id: null, text_id: null })),
    ]);

    expect(messages).toEqual([]);
    expect(unread).toEqual([expect.objectContaining({ deliveryId: "d1", reason: "No text id" })]);
  });
});

describe("wallTimeIn", () => {
  it.each([
    ["summer, Central", "2026-07-01 12:00:00", "US/Central", "2026-07-01T17:00:00.000Z"],
    ["winter, Central", "2025-12-01 12:00:00", "US/Central", "2025-12-01T18:00:00.000Z"],
    ["summer, Eastern", "2026-07-01 12:00:00", "America/New_York", "2026-07-01T16:00:00.000Z"],
    [
      "just before clocks go forward",
      "2026-03-08 01:30:00",
      "US/Central",
      "2026-03-08T07:30:00.000Z",
    ],
    [
      "just after clocks go forward",
      "2026-03-08 03:30:00",
      "US/Central",
      "2026-03-08T08:30:00.000Z",
    ],
    [
      "a zone the browser doesn't know, as Central",
      "2026-07-01 12:00:00",
      "Mars/Olympus",
      "2026-07-01T17:00:00.000Z",
    ],
  ])("reads %s", (_, wall, zone, utc) => {
    expect(wallTimeIn(wall, zone)?.toISOString()).toBe(utc);
  });

  it("gives null for a time that doesn't read", () => {
    expect(wallTimeIn("19 Jan 2026", "US/Central")).toBeNull();
  });
});
