import { describe, expect, it } from "vitest";
import { clientLeads, heldPeriod, periodOf, type Period } from "@/lib/leads";
import { toMessages, type Message } from "@/lib/messages";
import type { StoredApiRow } from "@/lib/callsling";
import { apiRow, apiTextPayload, callPayload, delivery } from "./fixtures/deliveries";

// "Now" for these tests: Tuesday 20 Oct 2026, noon Central.
const NOW = new Date("2026-10-20T17:00:00Z");
const DAY = 86_400_000;

let nextId = 1;

// One stored call, made up, `daysAgo` before NOW (fractions allowed).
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
      { call_id: id, caller_phone_number: caller, call_status: status, ...extra },
      Math.round(at / 1000),
    ),
  );
}

// Source labels by tracking number, as the CallSling page would give them.
const LABELS: Record<string, string> = { "+15550000002": "Google Business Profile" };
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

function leadsFrom(
  stored: (ReturnType<typeof call> | StoredApiRow)[],
  source?: string,
  period?: Period,
) {
  const deliveries = stored.filter((s): s is ReturnType<typeof call> => !("kind" in s));
  const apiRows = stored.filter((s): s is StoredApiRow => "kind" in s);
  return clientLeads({
    messages: toMessages(deliveries, apiRows).messages,
    sourceOf,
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

describe("clientLeads", () => {
  it("makes one Lead of one caller's calls, and two of two callers", () => {
    const view = leadsFrom([call(A, 1), call(A, 3), call(B, 2)]);

    expect(view.leads.map((l) => [l.callerNumber, l.messages.length])).toEqual([
      [A, 2],
      [B, 1],
    ]);
  });

  it("makes each call with no caller number a Lead of its own", () => {
    const view = leadsFrom([call(null, 1), call(null, 2)]);

    expect(view.leads).toHaveLength(2);
    expect(view.leads.every((l) => l.callerNumber === null && l.messages.length === 1)).toBe(true);
  });

  // Oldest call first in each case, as they happened.
  it.each([
    ["missed, missed, answered", "reached", ["missed", "no-answer", "completed"]],
    ["answered only", "reached", ["completed"]],
    ["answered, then missed", "follow-up", ["completed", "Missed"]],
    ["answered, answered", "follow-up", ["completed", "completed"]],
    ["missed, answered, missed", "follow-up", ["busy", "Recording", "failed"]],
    ["missed only", "never-reached", ["missed", "no-answer"]],
    ["an empty status alone", "never-reached", [null]],
  ])("a Lead whose calls were %s is %s", (_, state, statuses) => {
    const view = leadsFrom(statuses.map((s, i) => call(A, statuses.length - i, s)));

    expect(view.leads[0]!.state).toBe(state);
  });

  it("lists only Leads with a call in the last 30 days, with all their calls", () => {
    const view = leadsFrom([call(A, 2, "missed"), call(A, 60), call(B, 31)]);

    expect(view.leads.map((l) => l.callerNumber)).toEqual([A]);
    // Reached 60 days ago, calling again: a Follow-up, holding the call from before the period.
    expect(view.leads[0]!.state).toBe("follow-up");
    expect(view.leads[0]!.messages).toHaveLength(2);
  });

  it("calls a Lead new only when its first call is in the period", () => {
    const view = leadsFrom([call(A, 2), call(B, 3), call(B, 45)]);

    expect(view.leads.map((l) => [l.callerNumber, l.isNew])).toEqual([
      [A, true],
      [B, false],
    ]);
  });

  it("counts the people who called, the new ones, and each state", () => {
    const view = leadsFrom([
      call(A, 1, "completed"),
      call(B, 2, "missed"),
      call("+15550100003", 3, "missed"),
      call("+15550100003", 4, "completed"),
      call("+15550100004", 5, "completed"),
      call("+15550100004", 50, "completed"),
      call("+15550100005", 40, "missed"),
    ]);

    expect(view.headline).toEqual({
      people: 4,
      new: 3,
      reached: 1,
      followUps: 2,
      neverReached: 1,
    });
  });

  it("groups the list under a heading per Central day, latest first", () => {
    const view = leadsFrom([
      call(A, 0.1),
      // 00:30 Central on Tuesday, though it is still Monday in some places.
      call(B, 11.5 / 24),
      // 23:30 Central on Monday, already Tuesday in UTC.
      call("+15550100003", 12.5 / 24),
      call("+15550100004", 3),
    ]);

    expect(view.days.map((d) => [d.label, d.leads.map((l) => l.callerNumber)])).toEqual([
      ["Tuesday, October 20", [A, B]],
      ["Monday, October 19", ["+15550100003"]],
      ["Saturday, October 17", ["+15550100004"]],
    ]);
  });

  it.each([
    ["one answered call", [[3, "completed", 165]], "Called once · last talked Oct 17 for 2:45"],
    [
      "one answered call with no length",
      [[3, "completed", null]],
      "Called once · last talked Oct 17",
    ],
    // A stored 0 is a length, not a missing one (#155).
    [
      "one answered call of 0 seconds",
      [[3, "completed", 0]],
      "Called once · last talked Oct 17 for 0:00",
    ],
    ["one missed call", [[3, "missed", null]], "Called once · missed once · never answered"],
    ["one call with no status", [[3, null, null]], "Called once · never answered"],
    [
      "missed twice, then answered",
      [
        [9, "missed", null],
        [5, "no-answer", null],
        [3, "completed", 165],
      ],
      "Called 3 times since Oct 11 · missed twice, answered once · last talked Oct 17 for 2:45",
    ],
    [
      "answered twice, then missed three times",
      [
        [20, "completed", 60],
        [9, "completed", 125],
        [5, "busy", null],
        [4, "missed", null],
        [3, "failed", null],
      ],
      "Called 5 times since Sep 30 · missed 3 times, answered twice · last talked Oct 11 for 2:05",
    ],
  ] as const)("says what happened for %s", (_, calls, sentence) => {
    const view = leadsFrom(
      calls.map(([daysAgo, status, seconds]) =>
        call(A, daysAgo, status, { call_duration: seconds }),
      ),
    );

    expect(view.leads[0]!.sentence).toBe(sentence);
  });

  const UNLABELLED = { tracking_phone_number: "+15550000009" };

  it("counts people by the Source of their latest call, the most first, with who was never reached", () => {
    const view = leadsFrom([
      // A's latest call came in on the unlabelled number, so A counts there only.
      call(A, 1, "completed", UNLABELLED),
      call(A, 2, "completed"),
      call(B, 2, "missed"),
      call("+15550100003", 3, "completed"),
      call("+15550100004", 4, "missed", UNLABELLED),
      call("+15550100004", 5, "missed", UNLABELLED),
      call("+15550100005", 6, "completed", UNLABELLED),
    ]);

    expect(view.leads[0]!.source).toBe("+15550000009");
    expect(view.bySource).toEqual([
      { source: "+15550000009", people: 3, neverReached: 1 },
      { source: "Google Business Profile", people: 2, neverReached: 1 },
    ]);
  });

  it("narrows the headline and the list to one Source's people, keeping every Source listed", () => {
    const deliveries = [
      call(A, 1, "completed", UNLABELLED),
      call(B, 2, "missed"),
      call("+15550100003", 3, "completed"),
    ];

    const view = leadsFrom(deliveries, "Google Business Profile");

    expect(view.leads.map((l) => l.callerNumber)).toEqual([B, "+15550100003"]);
    expect(view.headline).toMatchObject({ people: 2, reached: 1, neverReached: 1 });
    expect(view.days.flatMap((d) => d.leads)).toHaveLength(2);
    expect(view.bySource.map((s) => s.source)).toEqual(["Google Business Profile", "+15550000009"]);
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

    expect(view.leads.map((l) => l.callerNumber)).toEqual([A]);
    expect(view.weeks.at(-1)).toEqual({ label: "Oct 19", calls: 2 });
  });

  it("doesn't make a Follow-up of two answered calls at the same moment", () => {
    const view = leadsFrom([call(A, 1), call(A, 1)]);

    expect(view.leads[0]!.messages).toHaveLength(2);
    expect(view.leads[0]!.state).toBe("reached");
  });

  describe("texts (#70)", () => {
    it("makes one Lead of a person's texts and calls, by their number", () => {
      const view = leadsFrom([text(A, 1), call(A, 2), text(B, 3)]);

      expect(view.leads.map((l) => [l.callerNumber, l.messages.map((m) => m.channel)])).toEqual([
        [A, ["text", "call"]],
        [B, ["text"]],
      ]);
    });

    // #77: the latest contact decides, and a text is a contact from the person.
    it.each([
      ["only texted", "never-reached", [text(A, 2), text(A, 1)]],
      ["texted, then an answered call", "reached", [text(A, 2), call(A, 1, "completed")]],
      ["an answered call, then a text", "follow-up", [call(A, 2, "completed"), text(A, 1)]],
      ["texted, then a missed call", "never-reached", [text(A, 2), call(A, 1, "missed")]],
    ])("a Lead who %s is %s", (_, state, stored) => {
      expect(leadsFrom(stored).leads[0]!.state).toBe(state);
    });

    it("lists a Lead whose only contact in the period is a text, and counts it", () => {
      const view = leadsFrom([text(A, 1), call(A, 45, "completed"), text(B, 2)]);

      expect(view.leads.map((l) => [l.callerNumber, l.state, l.isNew])).toEqual([
        [A, "follow-up", false],
        [B, "never-reached", true],
      ]);
      expect(view.headline).toEqual({
        people: 2,
        new: 1,
        reached: 0,
        followUps: 1,
        neverReached: 1,
      });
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

      expect(view.leads.map((l) => l.callerNumber)).toEqual([B, A]);
      expect(view.days.map((d) => d.label)).toEqual(["Friday, January 31", "Sunday, January 5"]);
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

      expect(view.leads.map((l) => l.callerNumber)).toEqual([A]);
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

      expect(view.leads.map((l) => l.callerNumber)).toEqual([B]);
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
