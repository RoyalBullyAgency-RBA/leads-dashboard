// #225: Oak Point's calls as reports.royalbully.com kept them, turned into rows for
// store_new_callsling_calls. Every row here is made up.
import {
  OAK_POINT_FEED,
  OAK_POINT_NUMBERS,
  oakPointPayload,
} from "../../scripts/oak-point-copy.ts";

function copyRow(callId: number, extra: Record<string, unknown> = {}) {
  // As jsonb keeps it: shortest key first.
  const call_data = {
    call_id: callId,
    call_date: "2025-03-04 10:11:12",
    call_status: "completed",
    caller_city: "Dallas",
    caller_state: "TX",
    call_duration: 40,
    recording_url: "https://example.com/rec.mp3",
    caller_country: "US",
    tracking_number_id: 20170334,
    caller_phone_number: "+15550000001",
    tracking_phone_number: "+15550000002",
    ...extra,
  };
  return {
    id: `row-${callId}`,
    call_id: callId,
    tracking_number_id: call_data.tracking_number_id,
    call_date: "2025-03-04T10:11:12+00:00",
    call_duration: call_data.call_duration,
    caller_phone_number: call_data.caller_phone_number,
    raw_caller_phone_number: call_data.caller_phone_number,
    synced_at: "2025-12-02T13:28:39.469071+00:00",
    created_at: "2025-12-02T13:28:39.469071+00:00",
    call_data,
  };
}

const copy = (rows: unknown[]) => ({ source: "made up", copied: "2026-11-19", rows });

describe("oakPointPayload", () => {
  it("makes each copied call a call row of the copy's feed, its call_data kept exactly", () => {
    const row = copyRow(901);
    const result = oakPointPayload(copy([row]));

    expect(result).toEqual({
      rows: [
        {
          kind: "call",
          callsling_id: "901",
          feed: OAK_POINT_FEED,
          read_at: "2025-12-02T13:28:39.469071+00:00",
          body: JSON.stringify(row.call_data),
          payload: row.call_data,
        },
      ],
      byNumber: { "20170334": 1 },
      first: "2025-03-04 10:11:12",
      last: "2025-03-04 10:11:12",
    });
    expect(OAK_POINT_FEED).toBe("oak-point-copy");
  });

  it("keeps a call repeated in the copy once, oldest call first, and counts each number", () => {
    const result = oakPointPayload(
      copy([
        copyRow(903, { call_date: "2025-06-01 09:00:00", tracking_number_id: 20171221 }),
        copyRow(902, { call_date: "2025-01-05 07:39:26" }),
        copyRow(903, { call_date: "2025-06-01 09:00:00", tracking_number_id: 20171221 }),
      ]),
    );

    expect("rows" in result && result.rows.map((r) => r.callsling_id)).toEqual(["902", "903"]);
    expect(result).toMatchObject({
      byNumber: { "20170334": 1, "20171221": 1 },
      first: "2025-01-05 07:39:26",
      last: "2025-06-01 09:00:00",
    });
  });

  it("refuses the whole copy when a row can't be read, saying which and why", () => {
    const result = oakPointPayload(
      copy([
        copyRow(904),
        { ...copyRow(905), call_id: 999 },
        { ...copyRow(906), call_data: "not an object" },
        { ...copyRow(907), synced_at: "whenever" },
        copyRow(908, { tracking_number_id: 12345 }),
      ]),
    );

    expect(result).toEqual({
      problems: [
        "row 2: its call_id isn't call_data's",
        "row 3: call_data isn't an object",
        "row 4: synced_at isn't a time",
        "row 5: tracking number 12345 isn't one of Oak Point's",
      ],
    });
  });

  it("refuses a file that isn't a copy", () => {
    expect(oakPointPayload({ rows: "nope" })).toEqual({ problems: ["the copy has no rows list"] });
    expect(OAK_POINT_NUMBERS).toEqual(["20170334", "20170912", "20171220", "20171221"]);
  });
});
