// Compatibility oracle from main c2bb7cc, src/lib/routing.ts, with local row types.
import type { Database } from "@/database.types";
type CallSlingCompany = Database["public"]["Tables"]["callsling_companies"]["Row"];
type CallSlingNumber = Database["public"]["Tables"]["callsling_numbers"]["Row"];
import type { StoredApiRow, StoredDelivery } from "./main-messages";

import {
  directionOf,
  newerFirst,
  readCallFields,
  toMessages,
  trackingNumbersOf,
  type Message,
  type UnreadDelivery,
} from "./main-messages";

type UnknownCompany = {
  companyId: string;
  companyName: string;
  campaignId: string | null;
  campaignName: string | null;
  callCount: number;
};

type Source = { name: string; labelled: boolean; count: number };

export type SeenNumber = {
  trackingNumberId: string;
  phoneNumber: string;
  source: string | null;
  companyId: string;
  companyName: string;
  campaignId: string | null;
  campaignName: string | null;
  callCount: number;
};

export type Routing = {
  messagesFor: (clientId: string, source?: string) => Message[];
  sourcesFor: (clientId: string) => Source[];
  sourceOf: (message: Message) => string;
  unassigned: { messages: Message[]; unread: UnreadDelivery[] };
  unknownCompanies: UnknownCompany[];
  numbers: SeenNumber[];
  isOurs: (phoneNumber: string) => boolean;
};

const NO_NUMBER = "No tracking number";

export function routeMessages({
  deliveries,
  apiRows = [],
  companies,
  numbers = [],
}: {
  deliveries: StoredDelivery[];
  apiRows?: StoredApiRow[];
  companies: CallSlingCompany[];
  numbers?: CallSlingNumber[];
}): Routing {
  // API calls name no company, so theirs is their tracking number's.
  const linkOf = new Map(companies.map((c) => [c.company_id, c]));
  const companyOfNumber = new Map(
    numbers.flatMap((n) =>
      n.company_id === null || n.company_id === ""
        ? []
        : [[n.tracking_number_id, n.company_id] as const],
    ),
  );
  const { messages, unread } = toMessages(deliveries, apiRows, {
    companyOfNumber: (trackingNumberId) => {
      const id = companyOfNumber.get(trackingNumberId);
      if (id === undefined) return null;
      return { id, name: linkOf.get(id)?.company_name ?? `Company ${id}` };
    },
    company: (id) => ({ id, name: linkOf.get(id)?.company_name ?? `Company ${id}` }),
  });
  const labelOf = new Map(
    numbers.flatMap((n) => {
      const label = n.source?.trim();
      return label === undefined || label === "" ? [] : [[n.tracking_number_id, label] as const];
    }),
  );
  const byClient = new Map<string, Message[]>();
  const unassigned: Message[] = [];

  // Messages arrive newest first, so each list stays newest first.
  for (const message of messages) {
    const clientId = (message.company && linkOf.get(message.company.id)?.client_id) ?? "";
    if (clientId !== "") {
      const mine = byClient.get(clientId) ?? [];
      mine.push(message);
      byClient.set(clientId, mine);
    } else {
      unassigned.push(message);
    }
  }

  // Either number of an outbound call may be ours.
  const listed = trackingNumbersOf(apiRows);
  const listedPhoneOf = new Map<string, string>();
  for (const n of listed) listedPhoneOf.set(n.trackingNumberId, n.phoneNumber);
  for (const n of numbers) listedPhoneOf.set(n.tracking_number_id, n.phone_number);

  const { unknownCompanies, seenNumbers } = discover(
    deliveries,
    messages,
    linkOf,
    labelOf,
    listedPhoneOf,
  );

  const ours = new Set(
    [
      ...numbers.map((n) => n.phone_number),
      ...seenNumbers.map((n) => n.phoneNumber),
      ...listed.map((n) => n.phoneNumber),
    ].map(digitsOf),
  );

  const labelFor = (message: Message) =>
    message.trackingNumberId === null ? undefined : labelOf.get(message.trackingNumberId);
  // An outbound call may name the person as its tracking number.
  const ourPhoneOf = new Map(seenNumbers.map((n) => [n.trackingNumberId, n.phoneNumber]));
  const ourNumberOf = (message: Message) =>
    directionOf(message) === "outbound" && message.trackingNumberId !== null
      ? ourPhoneOf.get(message.trackingNumberId)
      : undefined;
  const sourceOf = (message: Message) =>
    labelFor(message) ?? ourNumberOf(message) ?? message.trackingNumber ?? NO_NUMBER;

  return {
    messagesFor: (clientId, source) => {
      const mine = byClient.get(clientId) ?? [];
      return source === undefined ? mine : mine.filter((m) => sourceOf(m) === source);
    },
    sourcesFor: (clientId) => {
      const sources = new Map<string, Source>();
      for (const message of byClient.get(clientId) ?? []) {
        const name = sourceOf(message);
        const source = sources.get(name) ?? {
          name,
          labelled: labelFor(message) !== undefined,
          count: 0,
        };
        source.count++;
        sources.set(name, source);
      }
      return [...sources.values()].sort((a, b) =>
        a.count === b.count ? a.name.localeCompare(b.name) : b.count - a.count,
      );
    },
    sourceOf,
    isOurs: (phoneNumber) => ours.has(digitsOf(phoneNumber)),
    unassigned: { messages: unassigned, unread },
    unknownCompanies: unknownCompanies.sort((a, b) => a.companyName.localeCompare(b.companyName)),
    numbers: seenNumbers.sort((a, b) => {
      const byCompany = a.companyName.localeCompare(b.companyName);
      return byCompany !== 0 ? byCompany : a.phoneNumber.localeCompare(b.phoneNumber);
    }),
  };
}

function discover(
  deliveries: StoredDelivery[],
  messages: Message[],
  linkOf: Map<string, CallSlingCompany>,
  labelOf: Map<string, string>,
  listedPhoneOf: Map<string, string>,
) {
  const delivered = deliveries.flatMap((delivery) => {
    const fields = readCallFields(delivery);
    return fields === null
      ? []
      : [{ ...fields, receivedAt: delivery.received_at, deliveryId: delivery.id }];
  });
  const webhookCalls = new Set(delivered.map((call) => call.callKey));
  const apiOnly = messages
    .filter((message) => message.channel === "call" && !webhookCalls.has(message.key))
    .map((message) => ({
      callKey: message.key,
      at: message.at,
      company: message.company,
      campaign: message.campaign,
      trackingNumberId: message.trackingNumberId,
      trackingNumber: message.trackingNumber,
      direction: message.direction,
      callerNumber: message.callerNumber,
      receivedAt: "",
      deliveryId: message.shown.recordId,
    }));
  const calls = [...delivered, ...apiOnly].sort((a, b) => {
    // An invalid time gives NaN, and falls to the time received.
    const byTime = b.at.getTime() - a.at.getTime();
    return byTime !== 0 && !Number.isNaN(byTime) ? byTime : newerFirst(a.receivedAt, b.receivedAt);
  });
  const unknown = new Map<string, { found: UnknownCompany; calls: Set<string> }>();
  const numbers = new Map<string, { found: SeenNumber; calls: Set<string> }>();

  const knownPhoneOf = new Map(listedPhoneOf);
  for (const call of calls) {
    const { trackingNumberId, trackingNumber } = call;
    if (trackingNumberId === null || trackingNumber === null || directionOf(call) !== "inbound")
      continue;
    if (!knownPhoneOf.has(trackingNumberId)) knownPhoneOf.set(trackingNumberId, trackingNumber);
  }
  const oursOf = (call: (typeof calls)[number]): string | null => {
    const { trackingNumberId, trackingNumber, callerNumber } = call;
    if (directionOf(call) === "inbound" || trackingNumberId === null) return trackingNumber;
    const known = knownPhoneOf.get(trackingNumberId) ?? "";
    if (known !== "" && callerNumber !== null && digitsOf(callerNumber) === digitsOf(known))
      return callerNumber;
    return trackingNumber;
  };

  for (const call of calls) {
    const { campaign, company } = call;
    if (!company) continue;
    const callKey = call.callKey ?? `delivery:${call.deliveryId}`;
    const link = linkOf.get(company.id);
    if (!link) {
      const seen = unknown.get(company.id) ?? {
        found: {
          companyId: company.id,
          companyName: company.name,
          campaignId: campaign?.id ?? null,
          campaignName: campaign?.name ?? null,
          callCount: 0,
        },
        calls: new Set(),
      };
      seen.calls.add(callKey);
      unknown.set(company.id, seen);
    }
    const { trackingNumberId } = call;
    const trackingNumber = oursOf(call);
    if (trackingNumberId !== null && trackingNumber !== null) {
      const linkCampaignId = link?.campaign_id ?? "";
      const linkCampaign =
        linkCampaignId === ""
          ? null
          : { id: linkCampaignId, name: link?.campaign_name ?? `Campaign ${linkCampaignId}` };
      const seen = numbers.get(trackingNumberId) ?? {
        found: {
          trackingNumberId,
          phoneNumber: trackingNumber,
          source: labelOf.get(trackingNumberId) ?? null,
          companyId: company.id,
          companyName: link?.company_name ?? company.name,
          campaignId: (linkCampaign ?? campaign)?.id ?? null,
          campaignName: (linkCampaign ?? campaign)?.name ?? null,
          callCount: 0,
        },
        calls: new Set(),
      };
      seen.calls.add(callKey);
      numbers.set(trackingNumberId, seen);
    }
  }

  const counted = <T extends { callCount: number }>(seen: { found: T; calls: Set<string> }) => ({
    ...seen.found,
    callCount: seen.calls.size,
  });
  return {
    unknownCompanies: [...unknown.values()].map(counted),
    seenNumbers: [...numbers.values()].map(counted),
  };
}

function digitsOf(phoneNumber: string): string {
  const digits = phoneNumber.replace(/\D/g, "");
  return digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
}
