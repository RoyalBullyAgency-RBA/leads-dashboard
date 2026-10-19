import { describe, expect, it } from "vitest";
import { formatCentral, toMessages } from "@/lib/messages";
import { callPayload, delivery } from "./fixtures/deliveries";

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
      deliveryId: "d1",
    });
    expect(messages[0]!.at.toISOString()).toBe("2026-10-17T16:31:18.000Z");
  });

  it("lists every field CallSling sent, nested ones included", () => {
    const message = toMessages([delivery("d1", callPayload())]).messages[0]!;

    expect(message.fields).toContainEqual(["event", "user.call"]);
    expect(message.fields).toContainEqual(["call.call_duration", null]);
    expect(message.fields).toContainEqual(["call.company.company_name", "RoyalBully Agency"]);
    expect(message.fields).toHaveLength(18);
  });

  it("shows a call CallSling sent more than once only once, as its latest delivery", () => {
    const { messages } = toMessages([
      delivery("first", callPayload({ call_status: "in-progress" }), "2026-10-17T16:31:19Z"),
      delivery("later", callPayload({ call_duration: 42 }, 1792254700), "2026-10-17T16:31:40Z"),
    ]);

    expect(messages).toHaveLength(1);
    expect(messages[0]!).toMatchObject({
      deliveryId: "later",
      durationSec: 42,
      status: "completed",
    });
    expect(messages[0]!.earlier.map((v) => v.origins)).toEqual([
      [expect.objectContaining({ kind: "webhook", deliveryId: "first" })],
    ]);
    expect(messages[0]!.earlier[0]!.fields).toContainEqual(["call.call_status", "in-progress"]);
  });

  it("picks the later delivery when two arrive in the same millisecond", () => {
    const { messages } = toMessages([
      delivery("later", callPayload({ call_status: "completed" }), "2026-10-17T16:31:19.123900Z"),
      delivery("first", callPayload({ call_status: "ringing" }), "2026-10-17T16:31:19.123100Z"),
    ]);

    expect(messages[0]!.deliveryId).toBe("later");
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

    expect(message.fields).toContainEqual(["call.extra", {}]);
  });

  it("puts the newest Messages first", () => {
    const { messages } = toMessages([
      delivery("old", callPayload({ call_id: 1 }, 1792000000)),
      delivery("new", callPayload({ call_id: 2 }, 1792300000)),
    ]);

    expect(messages.map((m) => m.deliveryId)).toEqual(["new", "old"]);
  });

  it("keeps a delivery it can't read as a Message, marked, instead of dropping it", () => {
    const { messages, unread } = toMessages([
      delivery("text", { event: "user.sms", timestamp: 1792254678, sms: { body: "hi" } }),
      delivery("junk", null),
      delivery("call", callPayload()),
    ]);

    expect(messages.map((m) => m.deliveryId)).toEqual(["call"]);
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
