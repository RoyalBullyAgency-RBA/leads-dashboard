// Michael's transcripts (#233): the rows of `Callsling Jobs August 2025.xlsx` that hold one, each
// joined to its CallSling call and made ready for store_call_transcripts
// (supabase/migrations/*_call_transcripts.sql). scripts/build-michael-transcripts.mjs reads the
// files and runs this; the tests drive it on made-up rows.
//
// A row joins by the call ID at the end of its Recording URL, when the calls copy has that call;
// otherwise by the caller's number and the call's time, when exactly one call of that caller to the
// row's own tracking number, and named by no row, is within a minute. The sheet's Call Date is UTC: every row joined by ID matches its call's time to
// the second read that way. A row that joins to no call isn't stored, since a transcript is kept by
// call ID; it is listed for whoever runs the load.

export const MICHAEL_FILE = "Callsling Jobs August 2025.xlsx";

// What the Transcription column holds when the row has no transcript.
const NO_TRANSCRIPT = new Set(["", "No Transcription", "Download Failed", "No URL"]);
const WITHIN_MS = 60_000;

export type CopiedCall = {
  call_id: string | number;
  caller_phone_number: string | null;
  call_date: string;
  // The number the caller dialled, as CallSling's call record holds it.
  call_data?: { tracking_phone_number?: string | null } | null;
};

export type StoreRow = {
  call_id: string;
  source: string;
  source_kind: "file";
  source_version: null;
  text: string;
  transcribed_at: null;
};

export type Unjoined = {
  // The row's number in the sheet, its header being row 1.
  sheetRow: number;
  callDate: string;
  callerNumber: string;
  recordingCallId: string | null;
  reason: string;
};

const digits = (value: unknown) => String(value ?? "").replace(/\D/g, "");
// The US number without its country code, as the calls copy keeps it.
const tenDigits = (value: unknown) => digits(value).slice(-10);
const sheetTime = (value: string) => Date.parse(`${value.trim().replace(" ", "T")}Z`);

export function michaelTranscripts(sheet: string[][], calls: CopiedCall[]) {
  const [header = [], ...rows] = sheet;
  const column = (name: string) => {
    const at = header.findIndex((h) => h.trim() === name);
    if (at < 0) throw new Error(`The sheet has no "${name}" column.`);
    return at;
  };
  const DATE = column("Call Date");
  const URL = column("Recording URL");
  const CALLER = column("Caller Phone Number");
  const TRACKING = column("Tracking Phone Number");
  const TEXT = column("Transcription");

  const byId = new Map(calls.map((c) => [String(c.call_id), c]));
  const byCaller = new Map<string, CopiedCall[]>();
  for (const c of calls) {
    const key = tenDigits(c.caller_phone_number);
    if (key) byCaller.set(key, [...(byCaller.get(key) ?? []), c]);
  }

  type Row = { sheetRow: number; text: string; recordingCallId: string | null; cells: string[] };
  const withText: Row[] = [];
  for (const [i, cells] of rows.entries()) {
    const text = (cells[TEXT] ?? "").trim();
    if (NO_TRANSCRIPT.has(text)) continue;
    const recordingCallId = (cells[URL] ?? "").trim().match(/(\d+)\/?$/)?.[1] ?? null;
    withText.push({ sheetRow: i + 2, text, recordingCallId, cells });
  }

  const joined = new Map<number, { callId: string; text: string }>();
  const unjoinedAt = new Map<number, Unjoined>();
  const taken = new Set<string>();
  // The call IDs some row names, whether or not that row is kept.
  const named = new Set(withText.map((r) => r.recordingCallId).filter((id) => id && byId.has(id)));
  let joinedById = 0;
  let joinedByNumberAndTime = 0;
  const leave = (r: Row, reason: string) =>
    void unjoinedAt.set(r.sheetRow, {
      sheetRow: r.sheetRow,
      callDate: r.cells[DATE] ?? "",
      callerNumber: r.cells[CALLER] ?? "",
      recordingCallId: r.recordingCallId,
      reason,
    });
  const join = (r: Row, callId: string) => {
    taken.add(callId);
    joined.set(r.sheetRow, { callId, text: r.text });
  };

  // First every row that names its call: a guess by caller and time never takes a call a row names.
  const rest: Row[] = [];
  for (const r of withText) {
    if (!r.recordingCallId || !byId.has(r.recordingCallId)) rest.push(r);
    else if (taken.has(r.recordingCallId)) leave(r, "another row already has this call");
    else {
      join(r, r.recordingCallId);
      joinedById++;
    }
  }
  // Then the rest, by caller and time, onto a call to the row's own tracking number that no row
  // named.
  for (const r of rest) {
    const at = sheetTime(r.cells[DATE] ?? "");
    const tracking = tenDigits(r.cells[TRACKING]);
    const near = (byCaller.get(tenDigits(r.cells[CALLER])) ?? []).filter(
      (c) =>
        !named.has(String(c.call_id)) &&
        tracking !== "" &&
        tenDigits(c.call_data?.tracking_phone_number) === tracking &&
        Math.abs(Date.parse(c.call_date) - at) <= WITHIN_MS,
    );
    if (near.length === 0) leave(r, "no call with this ID, nor of this caller at this time");
    else if (near.length > 1) leave(r, "more than one call of this caller at this time");
    else if (taken.has(String(near[0]!.call_id))) leave(r, "another row already has this call");
    else {
      join(r, String(near[0]!.call_id));
      joinedByNumberAndTime++;
    }
  }

  const payload: StoreRow[] = [];
  const unjoined: Unjoined[] = [];
  for (const r of withText) {
    const j = joined.get(r.sheetRow);
    if (j)
      payload.push({
        call_id: j.callId,
        source: MICHAEL_FILE,
        source_kind: "file",
        source_version: null,
        text: j.text,
        transcribed_at: null,
      });
    else unjoined.push(unjoinedAt.get(r.sheetRow)!);
  }
  const transcripts = withText.length;

  return {
    payload,
    unjoined,
    counts: {
      rows: rows.length,
      transcripts,
      joinedById,
      joinedByNumberAndTime,
      unjoined: unjoined.length,
    },
  };
}
