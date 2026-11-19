import { describe, expect, it } from "vitest";
import {
  clientLeads,
  filterActivity,
  heldPeriod,
  leadsInTab,
  LEAD_STATES,
  periodOf,
  type Period,
} from "@/lib/leads";
import { toMessages, type Message } from "@/lib/messages";
import type { StoredApiRow, StoredDelivery } from "@/lib/callsling";
import { apiRow, apiTextPayload, callPayload, delivery, textPayload } from "./fixtures/deliveries";

// "Now" for these tests: Tuesday 20 Oct 2026, noon Central.
const NOW = new Date("2026-10-20T17:00:00Z");
const DAY = 86_400_000;

// Our tracking numbers: the labelled one the fixtures use, an unlabelled one, and a spare one only
// test calls use.
const OURS = "+15550000002";
const UNLABELLED_NUMBER = "+15550000009";
const SPARE_NUMBER = "+15550000008";
const OUR_NUMBERS = new Set([OURS, UNLABELLED_NUMBER, SPARE_NUMBER]);

let nextId = 1;

// One stored inbound call, made up, `daysAgo` before NOW (fractions allowed).
function call(
  caller: string | null,
  daysAgo: number,
  status: string | null = "completed",
  extra: Record<string, unknown> = {},
) {
  const id = nextId++;
  const at = NOW.getTime() - daysAgo * DAY;
  return delivery(
    `d${id}`,
    callPayload(
      {
        call_id: id,
        caller_phone_number: caller,
        call_status: status,
        direction: "Incoming",
        ...extra,
      },
      Math.round(at / 1000),
    ),
  );
}

// A call the Client made through CallSling: CallSling names the person as the caller.
function callBack(person: string, daysAgo: number, status = "completed") {
  return call(person, daysAgo, status, { direction: "Outbound" });
}

// A text the Client sent through CallSling, as the webhook delivers it.
function textBack(person: string, daysAgo: number, tracking = OURS) {
  const id = nextId++;
  const at = NOW.getTime() - daysAgo * DAY;
  return delivery(
    `d${id}`,
    textPayload(
      {
        sms_id: id,
        direction: "outbound",
        sender_phone_number: person,
        tracking_phone_number: tracking,
      },
      Math.round(at / 1000),
    ),
  );
}

// Source labels by tracking number, as the CallSling page would give them.
const LABELS: Record<string, string> = { [OURS]: "Google Business Profile" };
const sourceOf = (m: Message) => LABELS[m.trackingNumber ?? ""] ?? m.trackingNumber ?? "None";

// A Central wall time, as CallSling writes `text_date`.
const WALL = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "America/Chicago",
  dateStyle: "short",
  timeStyle: "medium",
});

// One stored text, made up, from `sender`, `daysAgo` before NOW. Its campaign is unknown, so its
// time is read in Central.
function text(sender: string, daysAgo: number): StoredApiRow {
  const id = nextId++;
  return apiRow(
    `t${id}`,
    "text",
    apiTextPayload({
      text_id: id,
      sender_phone_number: sender,
      text_date: WALL.format(new Date(NOW.getTime() - daysAgo * DAY)),
    }),
  );
}

function leadsFrom(stored: (StoredDelivery | StoredApiRow)[], source?: string, period?: Period) {
  const deliveries = stored.filter((s): s is StoredDelivery => !("kind" in s));
  const apiRows = stored.filter((s): s is StoredApiRow => "kind" in s);
  return clientLeads({
    messages: toMessages(deliveries, apiRows).messages,
    sourceOf,
    isOurs: (n) => OUR_NUMBERS.has(n),
    now: NOW,
    source,
    period,
  });
}

// One stored call, made up, at a moment given in UTC.
const callAt = (caller: string, at: string, status = "completed") =>
  call(caller, (NOW.getTime() - Date.parse(at)) / DAY, status);

const A = "+15550100001";
const B = "+15550100002";
const C = "+15550100003";
const D = "+15550100004";

describe("clientLeads", () => {
  it("makes one Lead of one caller's calls, and two of two callers", () => {
    const view = leadsFrom([call(A, 1), call(A, 3), call(B, 2)]);

    expect(view.leads.map((l) => [l.phoneNumber, l.messages.length])).toEqual([
      [A, 2],
      [B, 1],
    ]);
  });

  it("makes each call with no caller number a Lead of its own", () => {
    const view = leadsFrom([call(null, 1), call(null, 2)]);

    expect(view.leads).toHaveLength(2);
    expect(view.leads.every((l) => l.phoneNumber === null && l.messages.length === 1)).toBe(true);
  });

  // The five worked cases from #39's grilling, oldest Message first.
  it.each([
    ["missed, then nothing", "never-reached", () => [call(A, 3, "missed")]],
    ["answered, then nothing", "reached", () => [call(A, 3, "completed")]],
    ["answered, then missed", "needs-follow-up", () => [call(A, 3), call(A, 2, "missed")]],
    ["answered, then texted", "needs-follow-up", () => [call(A, 3), text(A, 2)]],
    [
      "answered, then the Client called back",
      "reached",
      () => [call(A, 3), call(A, 2, "missed"), callBack(A, 1, "no-answer")],
    ],
  ])("a Lead whose Messages were %s is %s", (_, state, stored) => {
    expect(leadsFrom(stored()).leads[0]!.state).toBe(state);
  });

  it.each([
    ["missed, missed, answered", "reached", ["missed", "no-answer", "completed"]],
    ["answered, answered", "reached", ["completed", "completed"]],
    ["missed, answered, missed", "needs-follow-up", ["busy", "Recording", "failed"]],
    ["answered, then an empty status", "needs-follow-up", ["completed", null]],
    ["missed only", "never-reached", ["missed", "no-answer"]],
    ["an empty status alone", "never-reached", [null]],
  ])("a Lead whose calls were %s is %s", (_, state, statuses) => {
    const view = leadsFrom(statuses.map((s, i) => call(A, statuses.length - i, s)));

    expect(view.leads[0]!.state).toBe(state);
  });

  it("counts a missed call, then a text back from the Client, as Reached", () => {
    const view = leadsFrom([call(A, 2, "missed"), textBack(A, 1)]);

    expect(view.leads.map((l) => [l.phoneNumber, l.state, l.messages.length])).toEqual([
      [A, "reached", 2],
    ]);
  });

  it("doesn't count the Client reaching out first as contact", () => {
    const view = leadsFrom([callBack(A, 2, "no-answer"), call(A, 1, "missed")]);

    expect(view.leads[0]!.state).toBe("never-reached");
  });

  it("files an outbound Message under its person, not our number", () => {
    // CallSling names the person as the caller on an outbound call, and as the sender on a text.
    const view = leadsFrom([call(A, 3, "missed"), callBack(A, 2), textBack(B, 1)]);

    expect(view.leads.map((l) => l.phoneNumber)).toEqual([B, A]);
    expect(view.leads.find((l) => l.phoneNumber === A)!.messages).toHaveLength(2);
  });

  it("files an outbound Message under its person whichever end CallSling names them", () => {
    const view = leadsFrom([
      call(OURS, 1, "completed", { direction: "Outbound", tracking_phone_number: A }),
    ]);

    expect(view.leads.map((l) => l.phoneNumber)).toEqual([A]);
  });

  it("joins an outbound Message between our own numbers, or neither, to no Lead, but lists it", () => {
    const view = leadsFrom([
      call(UNLABELLED_NUMBER, 1, "completed", { direction: "Outbound" }),
      textBack(A, 2, "+15559999999"),
    ]);

    expect(view.leads).toEqual([]);
    expect(view.activity.flatMap((d) => d.items.map((i) => [i.side, i.leadKey]))).toEqual([
      ["client", null],
      ["client", null],
    ]);
  });

  it("reads a Message with no direction as the person's", () => {
    const view = leadsFrom([call(A, 1, "missed", { direction: null })]);

    expect(view.leads.map((l) => [l.phoneNumber, l.state])).toEqual([[A, "never-reached"]]);
    expect(view.leads[0]!.thread.map((t) => t.side)).toEqual(["person"]);
  });

  it("lists only Leads with a Message in the last 30 days, with all their Messages", () => {
    const view = leadsFrom([call(A, 2, "missed"), call(A, 60), call(B, 31)]);

    expect(view.leads.map((l) => l.phoneNumber)).toEqual([A]);
    // Reached 60 days ago, missed today: worked out over every Message held.
    expect(view.leads[0]!.state).toBe("needs-follow-up");
    expect(view.leads[0]!.messages).toHaveLength(2);
  });

  it("marks a Lead new only when its first Message is in the period", () => {
    const view = leadsFrom([call(A, 2), call(B, 3), call(B, 45)]);

    expect(view.leads.map((l) => [l.phoneNumber, l.isNew])).toEqual([
      [A, true],
      [B, false],
    ]);
  });

  it("gives each Lead one state, so the three tabs add up to All", () => {
    const view = leadsFrom([
      call(A, 1, "completed"),
      call(B, 2, "missed"),
      call(C, 3, "missed"),
      call(C, 4, "completed"),
      call(D, 5, "completed"),
      call(D, 50, "completed"),
      call("+15550100005", 40, "missed"),
      text("+15550100006", 6),
    ]);

    expect(view.counts).toEqual({
      all: 5,
      "never-reached": 2,
      "needs-follow-up": 1,
      reached: 2,
    });
    expect(view.headline).toEqual({
      people: 5,
      new: 4,
      neverReached: 2,
      needsFollowUp: 1,
      reached: 2,
    });
    const tabs = LEAD_STATES.map((state) => leadsInTab(view, state));
    expect(tabs.map((t) => t.length).reduce((a, b) => a + b)).toBe(leadsInTab(view, "all").length);
    expect(new Set(tabs.flat().map((l) => l.key)).size).toBe(view.leads.length);
    expect(leadsInTab(view, "needs-follow-up").map((l) => l.phoneNumber)).toEqual([C]);
    expect(leadsInTab(view, "never-reached").map((l) => l.phoneNumber)).toEqual([
      B,
      "+15550100006",
    ]);
  });

  it("sorts Leads by latest contact, first and latest contact given", () => {
    const view = leadsFrom([call(A, 5), call(B, 1), call(A, 9)]);

    expect(view.leads.map((l) => l.phoneNumber)).toEqual([B, A]);
    const a = view.leads[1]!;
    expect(NOW.getTime() - a.firstAt.getTime()).toBe(9 * DAY);
    expect(NOW.getTime() - a.latestAt.getTime()).toBe(5 * DAY);
  });

  it("puts a Lead's calls and texts in one thread, oldest first, each on its side", () => {
    const view = leadsFrom([call(A, 3, "missed"), text(A, 2), textBack(A, 1.5), call(A, 1)]);

    expect(
      view.leads[0]!.thread.map((t) => [t.message.channel, t.side, kindOrBody(t.message)]),
    ).toEqual([
      ["call", "person", "missed"],
      ["text", "person", "Do you do roof inspections?"],
      ["text", "client", "Can you come look at my roof?"],
      ["call", "person", "completed"],
    ]);
  });

  it("lists every Message of the period by Central day, latest first, each with its Lead", () => {
    const view = leadsFrom([
      call(A, 0.1),
      // 00:30 Central on Tuesday, though it is still Monday in some places.
      callBack(B, 11.5 / 24),
      // 23:30 Central on Monday, already Tuesday in UTC.
      call(C, 12.5 / 24),
      call(D, 3),
      call(D, 40),
    ]);

    expect(view.activity.map((d) => [d.label, d.items.map((i) => [i.leadKey, i.side])])).toEqual([
      [
        "Tuesday, October 20",
        [
          [A, "person"],
          [B, "client"],
        ],
      ],
      ["Monday, October 19", [[C, "person"]]],
      ["Saturday, October 17", [[D, "person"]]],
    ]);
  });

  it("narrows Activity by Channel and by side", () => {
    const view = leadsFrom([call(A, 1), text(A, 2), textBack(A, 3), callBack(B, 4)]);
    const keys = (days: typeof view.activity) =>
      days.flatMap((d) => d.items.map((i) => `${i.message.channel}:${i.side}`));

    expect(keys(filterActivity(view.activity, { channel: "text" }))).toEqual([
      "text:person",
      "text:client",
    ]);
    expect(keys(filterActivity(view.activity, { side: "client" }))).toEqual([
      "text:client",
      "call:client",
    ]);
    expect(keys(filterActivity(view.activity, { channel: "call", side: "person" }))).toEqual([
      "call:person",
    ]);
  });

  it.each([
    [
      "one answered call",
      () => [call(A, 3, "completed", { call_duration: 165 })],
      "Called once · last talked Oct 17 for 2:45",
    ],
    [
      "one answered call with no length",
      () => [call(A, 3, "completed")],
      "Called once · last talked Oct 17",
    ],
    // A stored 0 is a length, not a missing one (#155).
    [
      "one answered call of 0 seconds",
      () => [call(A, 3, "completed", { call_duration: 0 })],
      "Called once · last talked Oct 17 for 0:00",
    ],
    ["one missed call", () => [call(A, 3, "missed")], "Called once · missed once · never answered"],
    ["one call with no status", () => [call(A, 3, null)], "Called once · never answered"],
    [
      "missed twice, then answered",
      () => [
        call(A, 9, "missed"),
        call(A, 5, "no-answer"),
        call(A, 3, "completed", { call_duration: 165 }),
      ],
      "Called 3 times since Oct 11 · missed twice, answered once · last talked Oct 17 for 2:45",
    ],
    [
      "answered twice, then missed three times",
      () => [
        call(A, 20, "completed", { call_duration: 60 }),
        call(A, 9, "completed", { call_duration: 125 }),
        call(A, 5, "busy"),
        call(A, 4, "missed"),
        call(A, 3, "failed"),
      ],
      "Called 5 times since Sep 30 · missed 3 times, answered twice · last talked Oct 11 for 2:05",
    ],
    [
      "a missed call, then a text back",
      () => [call(A, 4, "missed"), textBack(A, 3)],
      "Called once · missed once · the Client texted once",
    ],
    [
      "a missed call, then an answered call back",
      () => [call(A, 4, "missed"), callBack(A, 3)],
      "Called once · missed once · the Client called once · last talked Oct 17",
    ],
  ])("says what happened for %s", (_, stored, sentence) => {
    expect(leadsFrom(stored()).leads[0]!.sentence).toBe(sentence);
  });

  const UNLABELLED = { tracking_phone_number: UNLABELLED_NUMBER };

  it("counts people by the Source of their latest Message, the most first, with who was never reached", () => {
    const view = leadsFrom([
      // A's latest call came in on the unlabelled number, so A counts there only.
      call(A, 1, "completed", UNLABELLED),
      call(A, 2, "completed"),
      call(B, 2, "missed"),
      call(C, 3, "completed"),
      call(D, 4, "missed", UNLABELLED),
      call(D, 5, "missed", UNLABELLED),
      call("+15550100005", 6, "completed", UNLABELLED),
    ]);

    expect(view.leads[0]!.source).toBe(UNLABELLED_NUMBER);
    expect(view.bySource).toEqual([
      { source: UNLABELLED_NUMBER, people: 3, neverReached: 1 },
      { source: "Google Business Profile", people: 2, neverReached: 1 },
    ]);
  });

  it("narrows every tab, the headline and Activity to one Source, keeping every Source listed", () => {
    const view = leadsFrom(
      [call(A, 1, "completed", UNLABELLED), call(B, 2, "missed"), call(C, 3, "completed")],
      "Google Business Profile",
    );

    expect(view.leads.map((l) => l.phoneNumber)).toEqual([B, C]);
    expect(view.counts).toEqual({ all: 2, "never-reached": 1, "needs-follow-up": 0, reached: 1 });
    expect(leadsInTab(view, "reached").map((l) => l.phoneNumber)).toEqual([C]);
    expect(view.headline).toMatchObject({ people: 2, reached: 1, neverReached: 1 });
    expect(view.activity.flatMap((d) => d.items.map((i) => i.leadKey))).toEqual([B, C]);
    expect(view.bySource.map((s) => s.source)).toEqual([
      "Google Business Profile",
      UNLABELLED_NUMBER,
    ]);
    // Activity still opens a Lead of another Source.
    expect(view.byKey.get(A)?.phoneNumber).toBe(A);
  });

  // Review 1 of #181, F1: Activity filters each Message by its own Source, so it lists and accepts
  // every Source of the period's Messages, those of a Lead's older Messages and of Messages that
  // join no Lead too.
  it("gives Activity every Source of the period's Messages, the most first", () => {
    const messages = [
      call(A, 1, "completed"),
      // A's older call on the unlabelled number: A counts under Google only.
      call(A, 2, "completed", UNLABELLED),
      // A test call between our own numbers, on a number no Lead's latest Message came in on.
      call(OURS, 3, "completed", { direction: "Outbound", tracking_phone_number: SPARE_NUMBER }),
      call(B, 4, "missed"),
    ];
    const view = leadsFrom(messages);

    expect(view.bySource.map((s) => s.source)).toEqual(["Google Business Profile"]);
    expect(view.activitySources).toEqual([
      { source: "Google Business Profile", messages: 2 },
      { source: SPARE_NUMBER, messages: 1 },
      { source: UNLABELLED_NUMBER, messages: 1 },
    ]);
    const picked = leadsFrom(messages, SPARE_NUMBER);
    expect(picked.activity.flatMap((d) => d.items.map((i) => i.leadKey))).toEqual([null]);
    expect(picked.activitySources).toEqual(view.activitySources);
  });

  it("counts calls per Central week, Monday to Sunday, for 26 weeks ending this week", () => {
    const view = leadsFrom([
      call(A, 0.1),
      // Monday morning Central, this week.
      call(A, 1.2),
      // 23:30 Central on Sunday, already Monday in UTC: last week.
      call(B, 36.5 / 24),
      call(B, 4),
      // Older than 26 weeks: not counted.
      call(B, 26 * 7),
    ]);

    expect(view.weeks).toHaveLength(26);
    expect(view.weeks[0]!.label).toBe("Apr 27");
    expect(view.weeks.slice(-3)).toEqual([
      { label: "Oct 5", calls: 0 },
      { label: "Oct 12", calls: 2 },
      { label: "Oct 19", calls: 2 },
    ]);
  });

  it("counts the calls of the picked Source's people per week, as the list counts them", () => {
    const view = leadsFrom(
      [
        // A's latest call is on the labelled number, so A and both A's calls are its.
        call(A, 0.1),
        call(A, 0.2, "completed", UNLABELLED),
        // B's latest call is on the unlabelled number, so B's earlier labelled calls aren't.
        call(B, 0.1, "completed", UNLABELLED),
        call(B, 0.3),
        call(B, 0.4),
      ],
      "Google Business Profile",
    );

    expect(view.leads.map((l) => l.phoneNumber)).toEqual([A]);
    expect(view.weeks.at(-1)).toEqual({ label: "Oct 19", calls: 2 });
  });

  describe("texts (#70)", () => {
    it("makes one Lead of a person's texts and calls, by their number", () => {
      const view = leadsFrom([text(A, 1), call(A, 2), text(B, 3)]);

      expect(view.leads.map((l) => [l.phoneNumber, l.messages.map((m) => m.channel)])).toEqual([
        [A, ["text", "call"]],
        [B, ["text"]],
      ]);
    });

    it.each([
      ["only texted", "never-reached", () => [text(A, 2), text(A, 1)]],
      ["texted, then an answered call", "reached", () => [text(A, 2), call(A, 1, "completed")]],
      ["texted, then a missed call", "never-reached", () => [text(A, 2), call(A, 1, "missed")]],
    ])("a Lead who %s is %s", (_, state, stored) => {
      expect(leadsFrom(stored()).leads[0]!.state).toBe(state);
    });

    it("lists a Lead whose only contact in the period is a text, and counts it", () => {
      const view = leadsFrom([text(A, 1), call(A, 45, "completed"), text(B, 2)]);

      expect(view.leads.map((l) => [l.phoneNumber, l.state, l.isNew])).toEqual([
        [A, "needs-follow-up", false],
        [B, "never-reached", true],
      ]);
    });

    it.each([
      ["one text", () => [text(A, 3)], "Texted once"],
      ["three texts", () => [text(A, 9), text(A, 5), text(A, 3)], "Texted 3 times since Oct 11"],
      [
        "a text and an answered call",
        () => [text(A, 5), text(A, 4), call(A, 3, "completed", { call_duration: 165 })],
        "Called once · texted twice · last talked Oct 17 for 2:45",
      ],
      [
        "a text and a missed call",
        () => [text(A, 4), call(A, 3, "missed")],
        "Called once · texted once · missed once · never answered",
      ],
    ])("says what happened for %s", (_, stored, sentence) => {
      expect(leadsFrom(stored()).leads[0]!.sentence).toBe(sentence);
    });

    it("counts only calls in the calls per week", () => {
      const view = leadsFrom([call(A, 0.1), text(A, 0.2), text(B, 0.3)]);

      expect(view.weeks.at(-1)).toEqual({ label: "Oct 19", calls: 1 });
    });
  });

  // Review 1 of #239 (F1): a Client whose calls are all from 2025 is browsed by range.
  describe("a date range", () => {
    const C = "+15550100003";
    const D = "+15550100004";
    const JANUARY: Period = { from: "2025-01-05", to: "2025-01-31" };

    it("lists the Leads with a call between two Central days, both whole, by their latest in it", () => {
      const view = leadsFrom(
        [
          // 7:39 AM Central on Jan 5, and again this month.
          callAt(A, "2025-01-05T13:39:00Z"),
          callAt(A, "2026-10-15T14:00:00Z"),
          // 11:30 PM Central on Jan 31, already February in UTC: in the range.
          callAt(B, "2025-02-01T05:30:00Z", "missed"),
          // 12:30 AM Central on Feb 1, and 11:59 PM on Jan 4: outside it.
          callAt(C, "2025-02-01T06:30:00Z"),
          callAt(D, "2025-01-05T05:59:00Z"),
        ],
        undefined,
        JANUARY,
      );

      expect(view.leads.map((l) => l.phoneNumber)).toEqual([B, A]);
      // Placed by its Jan 5 call, holding every call the app has from it.
      expect(view.leads[1]!.latest.at.toISOString()).toBe("2025-01-05T13:39:00.000Z");
      expect(view.leads[1]!.messages).toHaveLength(2);
      expect(view.headline).toMatchObject({ people: 2, new: 2, neverReached: 1 });
      expect(view.period).toEqual({
        ...JANUARY,
        custom: true,
        label: "Jan 5, 2025 – Jan 31, 2025",
        inWords: "between Jan 5, 2025 and Jan 31, 2025",
      });
    });

    it("counts calls per week for the 26 weeks ending with the range's last, named with the year", () => {
      const view = leadsFrom(
        [callAt(A, "2025-01-05T13:39:00Z"), callAt(B, "2025-02-01T05:30:00Z")],
        undefined,
        JANUARY,
      );

      expect(view.weeks).toHaveLength(26);
      expect(view.weeks.slice(-2)).toEqual([
        { label: "Jan 20, 2025", calls: 0 },
        { label: "Jan 27, 2025", calls: 1 },
      ]);
      expect(view.weeks.find((w) => w.label === "Dec 30, 2024")).toEqual({
        label: "Dec 30, 2024",
        calls: 1,
      });
    });

    it("goes back to a longer range's first week, so none of its calls is left off", () => {
      const view = leadsFrom(
        [callAt(A, "2025-01-05T13:39:00Z"), callAt(B, "2025-12-01T14:15:00Z")],
        undefined,
        { from: "2025-01-05", to: "2025-12-01" },
      );

      // Dec 30, 2024 (the Monday of Jan 5) to Dec 1, 2025.
      expect(view.weeks).toHaveLength(49);
      expect(view.weeks[0]).toEqual({ label: "Dec 30, 2024", calls: 1 });
      expect(view.weeks.at(-1)).toEqual({ label: "Dec 1, 2025", calls: 1 });
    });

    it("is the last 30 days with none, named as before", () => {
      const view = leadsFrom([call(A, 2)]);

      expect(view.period).toEqual({
        from: "2026-09-20",
        to: "2026-10-20",
        custom: false,
        label: "Last 30 days",
        inWords: "in the last 30 days",
      });
    });

    it("takes a range from the address only when both are real dates in order", () => {
      expect(periodOf("2025-01-05", "2025-01-31")).toEqual(JANUARY);
      expect(periodOf("2025-01-05", "2025-01-05")).toEqual({
        from: "2025-01-05",
        to: "2025-01-05",
      });
      expect(periodOf("2025-01-31", "2025-01-05")).toBeUndefined();
      expect(periodOf("2025-02-30", "2025-03-01")).toBeUndefined();
      expect(periodOf("2025-1-5", "2025-01-31")).toBeUndefined();
      expect(periodOf("2025-01-05", undefined)).toBeUndefined();
    });

    // Review 2 of #239, F5: a date of the right shape that's no day at all is no range either.
    it.each([
      ["2025-13-01", "2025-12-01"],
      ["2025-01-05", "2025-00-31"],
      ["2025-01-32", "2025-02-01"],
      ["2025-01-05", "9999-99-99"],
    ])("takes no range from %s to %s, and doesn't throw", (from, to) => {
      expect(periodOf(from, to)).toBeUndefined();
    });

    // Review 2 of #239, F7: a week cut by the range counts only its calls in the range.
    it("counts a call after the range's last day in no week", () => {
      const view = leadsFrom(
        [
          // 11:30 PM Central on Jan 31, and 12:30 AM on Feb 1, the same week.
          callAt(A, "2025-02-01T05:30:00Z"),
          callAt(B, "2025-02-01T06:30:00Z"),
        ],
        undefined,
        JANUARY,
      );

      expect(view.leads.map((l) => l.phoneNumber)).toEqual([A]);
      expect(view.weeks.at(-1)).toEqual({ label: "Jan 27, 2025", calls: 1 });
    });

    it("counts a call before the range's first day in no week", () => {
      const view = leadsFrom(
        [
          // Monday Jan 6 and Wednesday Jan 8, Central, the same week.
          callAt(A, "2025-01-06T18:00:00Z"),
          callAt(B, "2025-01-08T18:00:00Z"),
        ],
        undefined,
        { from: "2025-01-08", to: "2025-01-31" },
      );

      expect(view.leads.map((l) => l.phoneNumber)).toEqual([B]);
      expect(view.weeks.find((w) => w.label === "Jan 6, 2025")).toEqual({
        label: "Jan 6, 2025",
        calls: 1,
      });
    });

    it("counts a Lead's calls outside the range in no week", () => {
      // One person, called in the range and again after it.
      const view = leadsFrom(
        [callAt(A, "2025-01-30T18:00:00Z"), callAt(A, "2025-02-01T18:00:00Z")],
        undefined,
        JANUARY,
      );

      expect(view.leads).toHaveLength(1);
      expect(view.weeks.reduce((n, w) => n + w.calls, 0)).toBe(1);
    });

    it("names the Central days holding every Message, for a Client with none lately", () => {
      const { messages } = toMessages(
        [callAt(A, "2025-01-05T13:39:00Z"), callAt(B, "2026-01-01T05:30:00Z")],
        [],
      );

      expect(heldPeriod(messages)).toEqual({ from: "2025-01-05", to: "2025-12-31" });
      expect(heldPeriod([])).toBeNull();
    });
  });
});

function kindOrBody(message: Message): string | null {
  return message.channel === "text" ? message.body : message.status;
}
