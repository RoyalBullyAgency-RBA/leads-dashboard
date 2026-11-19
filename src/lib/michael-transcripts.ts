// Michael's transcripts (#233): the rows of `Callsling Jobs August 2025.xlsx` that hold one, each
// joined to its CallSling call and made ready for store_call_transcripts
// (supabase/migrations/*_call_transcripts.sql). scripts/build-michael-transcripts.mjs reads the
// files and runs this; the tests drive it on made-up rows.
//
// A row joins by the call ID at the end of its Recording URL, when the calls copy has that call;
// otherwise by the caller's number and the call's time, when exactly one call of that caller is
// within a minute. The sheet's Call Date is UTC: every row joined by ID matches its call's time to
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
  const TEXT = column("Transcription");

  const byId = new Map(calls.map((c) => [String(c.call_id), c]));
  const byCaller = new Map<string, CopiedCall[]>();
  for (const c of calls) {
    const key = tenDigits(c.caller_phone_number);
    if (key) byCaller.set(key, [...(byCaller.get(key) ?? []), c]);
  }

  const payload: StoreRow[] = [];
  const unjoined: Unjoined[] = [];
  const taken = new Set<string>();
  let transcripts = 0;
  let joinedById = 0;
  let joinedByNumberAndTime = 0;

  for (const [i, row] of rows.entries()) {
    const text = (row[TEXT] ?? "").trim();
    if (NO_TRANSCRIPT.has(text)) continue;
    transcripts++;
    const recordingCallId = (row[URL] ?? "").trim().match(/(\d+)\/?$/)?.[1] ?? null;
    const callDate = row[DATE] ?? "";
    const callerNumber = row[CALLER] ?? "";
    const left = (reason: string) =>
      void unjoined.push({ sheetRow: i + 2, callDate, callerNumber, recordingCallId, reason });

    let callId: string | null = null;
    let how: "id" | "number and time" | null = null;
    if (recordingCallId && byId.has(recordingCallId)) {
      callId = recordingCallId;
      how = "id";
    } else {
      const at = sheetTime(callDate);
      const near = (byCaller.get(tenDigits(callerNumber)) ?? []).filter(
        (c) => Math.abs(Date.parse(c.call_date) - at) <= WITHIN_MS,
      );
      if (near.length === 1) {
        callId = String(near[0]!.call_id);
        how = "number and time";
      } else if (near.length > 1) {
        left("more than one call of this caller at this time");
        continue;
      }
    }
    if (!callId) {
      left("no call with this ID, nor of this caller at this time");
      continue;
    }
    if (taken.has(callId)) {
      left("another row already has this call");
      continue;
    }
    taken.add(callId);
    if (how === "id") joinedById++;
    else joinedByNumberAndTime++;
    payload.push({
      call_id: callId,
      source: MICHAEL_FILE,
      source_kind: "file",
      source_version: null,
      text,
      transcribed_at: null,
    });
  }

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
