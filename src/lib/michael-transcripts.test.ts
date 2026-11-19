import { describe, expect, it } from "vitest";
import { MICHAEL_FILE, michaelTranscripts } from "@/lib/michael-transcripts";

const HEADER = [
  "Call Date",
  "Recording URL",
  "Downloadable Recording URL",
  "Caller Phone Number",
  "Caller City",
  "Tracking Phone Number",
  "Lead",
  "Transcription",
];
const TRACKING = "15550100800";
const OTHER_TRACKING = "+15550100900";
// A made-up row of the sheet.
const row = (
  date: string,
  callId: string | null,
  caller: string,
  transcription: string,
  tracking = TRACKING,
) => [
  date,
  callId ? `https://callsling.com/recording-${callId}` : "",
  "",
  caller,
  "",
  tracking,
  "No",
  transcription,
];
// A made-up call of the copy, to the sheet's tracking number unless said otherwise.
const call = (call_id: number, caller: string, date: string, tracking = "+15550100800") => ({
  call_id,
  caller_phone_number: caller,
  call_date: date,
  call_data: { tracking_phone_number: tracking },
});
const calls = [
  call(1001, "5550100001", "2025-08-01T14:00:00+00:00"),
  call(1002, "5550100002", "2025-08-01T15:00:00+00:00"),
  call(1003, "5550100003", "2025-08-01T16:00:00+00:00"),
];

describe("michaelTranscripts", () => {
  it("joins a row to its call by the call ID at the end of its Recording URL", () => {
    const out = michaelTranscripts(
      [HEADER, row("2025-08-01 14:00:00", "1001", "15550100001", " Hello, my AC is out. ")],
      calls,
    );
    expect(out.payload).toEqual([
      {
        call_id: "1001",
        source: MICHAEL_FILE,
        source_kind: "file",
        source_version: null,
        text: "Hello, my AC is out.",
        transcribed_at: null,
      },
    ]);
    expect(out.counts).toMatchObject({ transcripts: 1, joinedById: 1, joinedByNumberAndTime: 0 });
  });

  it("skips the rows with no transcript", () => {
    const out = michaelTranscripts(
      [
        HEADER,
        row("2025-08-01 14:00:00", "1001", "15550100001", "No Transcription"),
        row("2025-08-01 15:00:00", "1002", "15550100002", "Download Failed"),
        row("2025-08-01 16:00:00", null, "15550100003", "No URL"),
        row("2025-08-01 16:00:00", "1003", "15550100003", "  "),
      ],
      calls,
    );
    expect(out.payload).toEqual([]);
    expect(out.counts).toMatchObject({ rows: 4, transcripts: 0 });
  });

  it("otherwise joins by caller number and call time, within a minute, when one call fits", () => {
    const out = michaelTranscripts(
      [
        HEADER,
        // Not a call in the copy by ID, but its caller called at that time.
        row("2025-08-01 15:00:30", "9999", "15550100002", "Words of 1002"),
        // No such caller at that time.
        row("2025-08-01 15:05:00", "9998", "15550100002", "Too late"),
        row("2025-08-01 16:00:00", "9997", "15550100009", "Unknown caller"),
      ],
      calls,
    );
    expect(out.payload.map((p) => [p.call_id, p.text])).toEqual([["1002", "Words of 1002"]]);
    expect(out.counts).toMatchObject({
      transcripts: 3,
      joinedById: 0,
      joinedByNumberAndTime: 1,
      unjoined: 2,
    });
    expect(out.unjoined.map((u) => u.sheetRow)).toEqual([3, 4]);
  });

  it("keeps one transcript per call: a second row for a call already joined is left unjoined", () => {
    const out = michaelTranscripts(
      [
        HEADER,
        row("2025-08-01 14:00:00", "1001", "15550100001", "First"),
        row("2025-08-01 14:00:00", "1001", "15550100001", "Second"),
      ],
      calls,
    );
    expect(out.payload.map((p) => p.text)).toEqual(["First"]);
    expect(out.unjoined).toEqual([
      expect.objectContaining({ sheetRow: 3, reason: "another row already has this call" }),
    ]);
  });

  it("joins by caller and time only onto a call to the row's own tracking number", () => {
    const out = michaelTranscripts(
      [
        HEADER,
        // The caller's only nearby call went to another business's number.
        row("2025-08-02 10:00:00", null, "15550100004", "Not this call"),
        // Of two nearby calls of this caller, one went to the row's number.
        row("2025-08-02 11:00:10", null, "15550100005", "Words of 1006"),
        // The copy doesn't say where this caller's nearby call went.
        row("2025-08-02 12:00:00", null, "15550100006", "Unknown destination"),
      ],
      [
        call(1004, "5550100004", "2025-08-02T10:00:00+00:00", OTHER_TRACKING),
        call(1005, "5550100005", "2025-08-02T11:00:00+00:00", OTHER_TRACKING),
        call(1006, "5550100005", "2025-08-02T11:00:20+00:00"),
        { call_id: 1007, caller_phone_number: "5550100006", call_date: "2025-08-02T12:00:00Z" },
      ],
    );
    expect(out.payload.map((p) => [p.call_id, p.text])).toEqual([["1006", "Words of 1006"]]);
    expect(out.unjoined.map((u) => u.sheetRow)).toEqual([2, 4]);
  });

  it("claims every call ID a row names before matching other rows by caller and time", () => {
    const out = michaelTranscripts(
      [
        HEADER,
        // No recording ID, near call 1001, which a later row names.
        row("2025-08-01 14:00:10", null, "15550100001", "Guessed 1001"),
        row("2025-08-01 14:00:00", "1001", "15550100001", "Words of 1001"),
        // No recording ID, near 1008 and 1009; a later row names 1009, so this one is 1008's.
        row("2025-08-03 09:00:00", null, "15550100007", "Words of 1008"),
        row("2025-08-03 09:00:30", "1009", "15550100007", "Words of 1009"),
      ],
      [
        ...calls,
        call(1008, "5550100007", "2025-08-03T09:00:00+00:00"),
        call(1009, "5550100007", "2025-08-03T09:00:30+00:00"),
      ],
    );
    expect(out.payload.map((p) => [p.call_id, p.text])).toEqual([
      ["1001", "Words of 1001"],
      ["1008", "Words of 1008"],
      ["1009", "Words of 1009"],
    ]);
    expect(out.counts).toMatchObject({ joinedById: 2, joinedByNumberAndTime: 1, unjoined: 1 });
    expect(out.unjoined).toEqual([
      expect.objectContaining({
        sheetRow: 2,
        reason: "no call with this ID, nor of this caller at this time",
      }),
    ]);
  });

  it("refuses a sheet without the columns it reads", () => {
    expect(() => michaelTranscripts([["Call Date", "Transcription"]], calls)).toThrow(
      /Recording URL/,
    );
  });
});
