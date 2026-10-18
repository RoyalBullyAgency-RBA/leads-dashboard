// Stored CallSling deliveries for unit tests, in the shape of the real `user.call` delivery of
// 2026-10-17, with made-up numbers and ids.
import type { StoredDelivery } from "@/lib/callsling";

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
