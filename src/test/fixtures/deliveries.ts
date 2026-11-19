// Stored CallSling deliveries for unit tests, in the shape of the real `user.call` delivery of
// 2026-10-17, with made-up numbers and ids.
import type { StoredApiRow, StoredDelivery } from "@/lib/callsling";

export function callPayload(overrides: Record<string, unknown> = {}, timestamp = 1792254678) {
  return {
    event: "user.call",
    timestamp,
    call: {
      call_id: 111,
      call_duration: null,
      caller_phone_number: "+15550000001",
      call_date: "2026-10-17 12:31:09",
      call_status: "completed",
      caller_city: null,
      caller_country: null,
      caller_state: null,
      direction: "Outbound",
      tracking_phone_number: "+15550000002",
      recording_url: "https://callsling.com/recording-111",
      tracking_number_id: 222,
      company: { company_name: "RoyalBully Agency", company_id: 1 },
      campaign: { campaign_name: "RoyalBully Agency", campaign_id: 10 },
      ...overrides,
    },
  };
}

export function delivery(
  id: string,
  payload: unknown,
  receivedAt = "2026-10-17T16:31:19Z",
): StoredDelivery {
  return {
    id,
    received_at: receivedAt,
    content_type: "application/json",
    body: JSON.stringify(payload),
    payload,
  };
}

// Stored API rows (#68), in the shape of the history copy's pages of 2026-10-20 (#65), with made-up
// numbers and ids.
export function apiRow(
  id: string,
  kind: StoredApiRow["kind"],
  payload: unknown,
  {
    feed = "history",
    readAt = "2026-10-20T18:08:49Z",
    storedAt = "2026-10-22T12:00:00Z",
  }: {
    feed?: StoredApiRow["feed"];
    readAt?: string;
    storedAt?: string;
  } = {},
): StoredApiRow {
  const idField = {
    call: "call_id",
    text: "text_id",
    tracking_number: "tracking_number_id",
    company: "company_id",
    campaign: "campaign_id",
  }[kind];
  const callslingId =
    typeof payload === "object" && payload !== null
      ? (payload as Record<string, unknown>)[idField]
      : null;
  return {
    id,
    kind,
    callsling_id: callslingId === null || callslingId === undefined ? null : String(callslingId),
    feed,
    read_at: readAt,
    stored_at: storedAt,
    body: JSON.stringify(payload),
    payload,
  };
}

// A row of `all-calls`: no direction, company or campaign, and `call_date` with no time zone.
export function apiCallPayload(overrides: Record<string, unknown> = {}) {
  return {
    call_id: 111,
    caller_phone_number: "+15550000001",
    call_duration: 25,
    call_date: "2026-10-17 11:30:44",
    call_status: "Missed",
    caller_city: "Dallas",
    caller_country: "US",
    caller_state: "TX",
    recording_url: "",
    tracking_phone_number: "+15550000002",
    tracking_number_id: 222,
    ...overrides,
  };
}

// A tracking number on a campaign, and the campaign with its time zone, as `tracking-numbers` and
// `all-campaigns` list them.
export function numberAndCampaign(
  trackingNumberId: string,
  campaignId: string,
  timeZone: string,
  companyId: string | null = "1",
): StoredApiRow[] {
  return [
    apiRow(`tn-${trackingNumberId}`, "tracking_number", {
      campaign_id: campaignId,
      company_id: companyId,
      tracking_number_id: trackingNumberId,
      tracking_phone_number: "+15550000002",
      number_status: companyId ? "Active" : "Inactive",
    }),
    apiRow(`camp-${campaignId}`, "campaign", {
      campaign_id: campaignId,
      company_id: companyId ?? "0",
      campaign_name: `Campaign ${campaignId}`,
      status: "active",
      time_zone: timeZone,
    }),
  ];
}

// A row of `all-text`: every one `Incoming`, its company and campaign by ID (0 for none), and
// `text_date` with no time zone (#65).
export function apiTextPayload(overrides: Record<string, unknown> = {}) {
  return {
    text_id: 4727866,
    text_date: "2026-10-19 09:05:00",
    text_type: "Incoming",
    company_id: "1",
    campaign_id: "10",
    tracking_number_id: 222,
    tracking_phone_number: "+15550000002",
    sender_phone_number: "+15550000001",
    sender_city: "Dallas",
    sender_state: "TX",
    sender_country: "US",
    text_body: "Do you do roof inspections?",
    ...overrides,
  };
}

// A `user.text` delivery, in the shape of the webhook's of 2026-10-30 (#174): `sms_id` is the API's
// `text_id`, its own `text_id` is null, and it names no company or campaign.
export function textPayload(overrides: Record<string, unknown> = {}, timestamp = 1793406235) {
  return {
    event: "user.text",
    timestamp,
    text: {
      direction: "Incoming",
      sender_city: null,
      sender_country: null,
      sender_phone_number: "+15550000001",
      sender_state: null,
      sms_id: 4727866,
      text_body: "Can you come look at my roof?",
      text_date: "2026-10-30 20:23:55",
      text_id: null,
      tracking_number_id: "222",
      tracking_phone_number: "+15550000002",
      ...overrides,
    },
  };
}
