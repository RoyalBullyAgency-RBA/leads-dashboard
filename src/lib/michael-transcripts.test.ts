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
// A made-up row of the sheet.
const row = (date: string, callId: string | null, caller: string, transcription: string) => [
  date,
  callId ? `https://callsling.com/recording-${callId}` : "",
  "",
  caller,
  "",
  "15550100800",
  "No",
  transcription,
];
const calls = [
  { call_id: 1001, caller_phone_number: "5550100001", call_date: "2025-08-01T14:00:00+00:00" },
  { call_id: 1002, caller_phone_number: "5550100002", call_date: "2025-08-01T15:00:00+00:00" },
  { call_id: 1003, caller_phone_number: "5550100003", call_date: "2025-08-01T16:00:00+00:00" },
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

  it("refuses a sheet without the columns it reads", () => {
    expect(() => michaelTranscripts([["Call Date", "Transcription"]], calls)).toThrow(
      /Recording URL/,
    );
  });
});
