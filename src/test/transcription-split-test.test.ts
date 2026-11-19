// @vitest-environment node
import { describe, expect, it } from "vitest";

import {
  DRAFT,
  draftReference,
  entitiesOf,
  labelsOf,
  pickRecordings,
  scoreArm,
  sumUsage,
  type Candidate,
} from "../../scripts/transcription-split-test-lib";

// Made-up calls: ids, lengths and statuses only.
function calls(n: number, status = "completed", from = 30): Candidate[] {
  return Array.from({ length: n }, (_, i) => ({ callId: `c${i}`, seconds: from + i * 20, status }));
}

describe("pickRecordings", () => {
  it("takes 20 answered calls of a minute or more, the longest over 10 minutes among them, spread over the lengths", () => {
    const pool = [
      ...calls(60),
      ...calls(30, "Missed").map((c) => ({ ...c, callId: `m${c.callId}` })),
    ];
    pool.push({ callId: "long", seconds: 1500, status: "Completed" });
    const picked = pickRecordings(pool);
    expect(picked).toHaveLength(20);
    expect(new Set(picked.map((c) => c.callId)).size).toBe(20);
    expect(picked.every((c) => c.seconds >= 60 && !c.callId.startsWith("m"))).toBe(true);
    expect(picked.map((c) => c.callId)).toContain("long");
    expect(picked.filter((c) => c.seconds > 600).length).toBeGreaterThanOrEqual(1);
    const lengths = picked.map((c) => c.seconds);
    expect(Math.min(...lengths)).toBeLessThan(200);
    expect(Math.max(...lengths.filter((s) => s < 1500))).toBeGreaterThan(900);
  });

  it("refuses when no answered call is over 10 minutes, or too few are stored", () => {
    expect(() => pickRecordings(calls(40, "completed", 60).slice(0, 20))).toThrow(
      /over 10 minutes/,
    );
    expect(() =>
      pickRecordings([
        ...calls(5, "completed", 60),
        { callId: "l", seconds: 700, status: "completed" },
      ]),
    ).toThrow(/needs 20/);
  });
});

describe("entitiesOf", () => {
  it("finds phone numbers written or spoken as digits, names after a cue, and street addresses", () => {
    const text = [
      "Business: Thanks for calling, this is Dana.",
      "Caller: Hi, my name is Jordan Example. My number is (555) 010-0199,",
      "or five five five, zero one zero, zero one two three.",
      "I'm at 42 North Maple Street, near 7 Oak Ave.",
    ].join("\n");
    expect(entitiesOf(text)).toEqual({
      phones: ["5550100123", "5550100199"],
      names: ["dana", "jordan example"],
      streets: ["42 north maple st", "7 oak ave"],
    });
  });

  it("doesn't take a greeting for a name", () => {
    expect(entitiesOf("Hi, this is Yeah. I'm Just calling. It's Good.").names).toEqual([]);
  });
});

describe("labelsOf", () => {
  it("reads Caller and Business labels and who speaks first", () => {
    expect(labelsOf("Business: Hello\nCaller: Hi\n**Business:** Sure")).toEqual({
      speakers: ["Business", "Caller"],
      turns: 3,
      first: "Business",
    });
    expect(labelsOf("Hello there. Hi.")).toEqual({ speakers: [], turns: 0, first: null });
  });
});

describe("the reference and scores", () => {
  const texts = {
    gpt: { a: "My number is 555 010 0199. My name is Robin.", b: "Call 555-010-0100." },
    gemini: { a: "my number is 5550100199, my name is Robin", b: "Call 555 010 0100." },
    flash: {
      a: "Business: Hello.\nCaller: My number is 555 010 0198. My name is Robin.",
      b: "Business: Hi\nCaller: Call 555 010 0100 at 12 Elm Road.",
    },
  };

  it("drafts a reference from what two transcripts agree on, marked as not yet checked", () => {
    const byCall: Record<string, Record<string, string>> = {};
    for (const [arm, perCall] of Object.entries(texts)) {
      for (const [id, text] of Object.entries(perCall)) (byCall[id] ??= {})[arm] = text;
    }
    const reference = draftReference(byCall);
    expect(reference.status).toBe(DRAFT);
    expect(reference.calls["a"]).toEqual({
      phones: ["5550100199"],
      names: ["robin"],
      streets: [],
      firstSpeaker: "Business",
    });
    expect(reference.calls["b"]!.streets).toEqual([]);
  });

  it("counts each arm's matches, misses and extras, and whether its labels are right", () => {
    const reference = {
      status: "checked by Stefan",
      note: "",
      calls: {
        a: { phones: ["5550100199"], names: ["robin"], streets: [], firstSpeaker: "Business" },
        b: { phones: ["5550100100"], names: [], streets: ["12 elm rd"], firstSpeaker: "Business" },
      },
    };
    expect(scoreArm(texts.flash, reference)).toEqual({
      calls: 2,
      phones: { reference: 2, matched: 1, missed: 1, extra: 1 },
      names: { reference: 1, matched: 1, missed: 0, extra: 0 },
      streets: { reference: 1, matched: 1, missed: 0, extra: 0 },
      labelsPresent: 2,
      labelsChecked: 2,
      labelsRight: 2,
    });
    const gpt = scoreArm(texts.gpt, reference);
    expect(gpt.phones).toEqual({ reference: 2, matched: 2, missed: 0, extra: 0 });
    expect(gpt.streets.missed).toBe(1);
    expect([gpt.labelsPresent, gpt.labelsRight]).toEqual([0, 0]);
  });

  it("sums the gateway's usage figures by name", () => {
    expect(
      sumUsage([{ prompt_tokens: 10, details: { audio: 4 } }, null, { prompt_tokens: 5 }]),
    ).toEqual({
      prompt_tokens: 15,
      "details.audio": 4,
    });
  });
});
