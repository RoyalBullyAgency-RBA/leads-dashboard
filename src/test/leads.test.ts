import { describe, expect, it } from "vitest";
import { clientLeads } from "@/lib/leads";
import { toMessages, type Message } from "@/lib/messages";
import { callPayload, delivery } from "./fixtures/deliveries";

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

function leadsFrom(deliveries: ReturnType<typeof call>[], source?: string) {
  return clientLeads({ messages: toMessages(deliveries).messages, sourceOf, now: NOW, source });
}

const A = "+15550100001";
const B = "+15550100002";

describe("clientLeads", () => {
  it("makes one Lead of one caller's calls, and two of two callers", () => {
    const view = leadsFrom([call(A, 1), call(A, 3), call(B, 2)]);

    expect(view.leads.map((l) => [l.callerNumber, l.calls.length])).toEqual([
      [A, 2],
      [B, 1],
    ]);
  });

  it("makes each call with no caller number a Lead of its own", () => {
    const view = leadsFrom([call(null, 1), call(null, 2)]);

    expect(view.leads).toHaveLength(2);
    expect(view.leads.every((l) => l.callerNumber === null && l.calls.length === 1)).toBe(true);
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
    expect(view.leads[0]!.calls).toHaveLength(2);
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

    expect(view.leads[0]!.calls).toHaveLength(2);
    expect(view.leads[0]!.state).toBe("reached");
  });
});
