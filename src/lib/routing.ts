// Which Client each Message belongs to (#27, "Routing"). A pure function over what is stored: the
// deliveries and API rows, read into Messages (#68), the CallSling companies with their links, and
// the tracking numbers with their companies and Source labels. Nothing is routed by names in code, and nothing is dropped: a
// Message no link claims waits in Unassigned (2026-10-18, #26).
import type { StoredApiRow, StoredDelivery } from "@/lib/callsling";
import type { CallSlingCompany, CallSlingNumber } from "@/lib/clients";
import { phoneMatchDigits } from "@/lib/phone-match";
import {
  directionOf,
  newerFirst,
  readCallFields,
  toMessages,
  trackingNumbersOf,
  type Message,
  type UnreadDelivery,
} from "@/lib/messages";

// A company seen in a delivery that the companies table doesn't have yet, named as CallSling named
// it in its newest call. The CallSling page lists it as not assigned.
export type UnknownCompany = {
  companyId: string;
  companyName: string;
  campaignId: string | null;
  campaignName: string | null;
  // The calls whose deliveries name it, each once however often CallSling sent it.
  callCount: number;
};

// Where a Client's calls come from (#32): a tracking number's Source label, shared by every number
// with that label, or the phone number itself while it has none (#27, story 27).
export type Source = { name: string; labelled: boolean; count: number };

// A tracking number seen in a delivery, with its saved Source label if it has one. Its phone
// number and company are from its newest call, named as the companies table names them, or as
// CallSling did for a company the table doesn't have yet.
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
  // A Client's Messages, newest first, from one Source if `source` is given; none for a Client
  // nothing is linked to.
  messagesFor: (clientId: string, source?: string) => Message[];
  // The Sources of a Client's Messages, the most Messages first.
  sourcesFor: (clientId: string) => Source[];
  // The name of a Message's Source, as `sourcesFor` gives it.
  sourceOf: (message: Message) => string;
  // Messages from a company not linked to a Client, and deliveries the app couldn't read.
  unassigned: { messages: Message[]; unread: UnreadDelivery[] };
  // Found in every delivery that names them, not only in the Messages: a delivery that can't be
  // read as a Message, or an earlier delivery of a call, may name one no Message does (review of
  // #27, 2026-10-18).
  unknownCompanies: UnknownCompany[];
  // Every number seen in a delivery, linked or not, by company name and then phone number. The
  // CallSling page labels them.
  numbers: SeenNumber[];
  // Whether a phone number is one of our tracking numbers: one the numbers table, a delivery or
  // CallSling's list of tracking numbers names. An outbound Message's person is its other number
  // (#174).
  isOurs: (phoneNumber: string) => boolean;
};

// The rare call with no tracking number at all still gets a Source, so it can be filtered too.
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
  // By company, not campaign (#67): API calls name neither, so theirs is their tracking number's.
  // A number with no company (an Inactive one, say) leaves its calls in Unassigned.
  const linkOf = new Map(companies.map((c) => [c.company_id, c]));
  const companyOfNumber = new Map(
    numbers.flatMap((n) => (n.company_id ? [[n.tracking_number_id, n.company_id] as const] : [])),
  );
  const { messages, unread } = toMessages(deliveries, apiRows, {
    companyOfNumber: (trackingNumberId) => {
      const id = companyOfNumber.get(trackingNumberId);
      if (!id) return null;
      return { id, name: linkOf.get(id)?.company_name ?? `Company ${id}` };
    },
    company: (id) => ({ id, name: linkOf.get(id)?.company_name ?? `Company ${id}` }),
  });
  const labelOf = new Map(
    numbers.flatMap((n) => {
      const label = n.source?.trim();
      return label ? [[n.tracking_number_id, label] as const] : [];
    }),
  );
  const byClient = new Map<string, Message[]>();
  const unassigned: Message[] = [];

  // Messages arrive newest first, so each list stays newest first.
  for (const message of messages) {
    const clientId = message.company ? linkOf.get(message.company.id)?.client_id : undefined;
    if (clientId) {
      const mine = byClient.get(clientId) ?? [];
      mine.push(message);
      byClient.set(clientId, mine);
    } else {
      unassigned.push(message);
    }
  }

  // Each tracking number's phone number, as the numbers table and CallSling's list name it. An
  // outbound call is read against these, as either of its numbers may be ours (review 1 of #181).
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
    message.trackingNumberId ? labelOf.get(message.trackingNumberId) : undefined;
  // An outbound call may name the person as its tracking number, so an unlabelled one is named by
  // our number for its tracking number ID, as discovery found it (review 1 of #181).
  const ourPhoneOf = new Map(seenNumbers.map((n) => [n.trackingNumberId, n.phoneNumber]));
  const ourNumberOf = (message: Message) =>
    directionOf(message) === "outbound" && message.trackingNumberId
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
      return [...sources.values()].sort(
        (a, b) => b.count - a.count || a.name.localeCompare(b.name),
      );
    },
    sourceOf,
    isOurs: (phoneNumber) => ours.has(digitsOf(phoneNumber)),
    unassigned: { messages: unassigned, unread },
    unknownCompanies: unknownCompanies.sort((a, b) => a.companyName.localeCompare(b.companyName)),
    numbers: seenNumbers.sort(
      (a, b) =>
        a.companyName.localeCompare(b.companyName) || a.phoneNumber.localeCompare(b.phoneNumber),
    ),
  };
}

// Unknown companies and tracking numbers, from every call delivery that names them, and every
// call only the API has, through its tracking number's company. A number's phone number is ours
// end of the call: an inbound call's tracking number, and on an outbound call, whichever of its two
// numbers is the one the numbers table, CallSling's list or an inbound call names for its tracking
// number ID, else its tracking number, as CallSling usually writes it (review 1 of #181). Texts aren't counted: the
// CallSling page counts calls. A call is counted once however
// many versions CallSling sent of it; a delivery with no call ID counts as a call of its own. Each
// is named from its newest call.
function discover(
  deliveries: StoredDelivery[],
  messages: Message[],
  linkOf: Map<string, CallSlingCompany>,
  labelOf: Map<string, string>,
  listedPhoneOf: Map<string, string>,
) {
  const delivered = deliveries.flatMap((delivery) => {
    const fields = readCallFields(delivery);
    return fields ? [{ ...fields, receivedAt: delivery.received_at, deliveryId: delivery.id }] : [];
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
  const calls = [...delivered, ...apiOnly].sort(
    (a, b) => b.at.getTime() - a.at.getTime() || newerFirst(a.receivedAt, b.receivedAt),
  );
  const unknown = new Map<string, { found: UnknownCompany; calls: Set<string> }>();
  const numbers = new Map<string, { found: SeenNumber; calls: Set<string> }>();

  // Ours for each tracking number ID: as listed, else as its newest inbound call names it.
  const knownPhoneOf = new Map(listedPhoneOf);
  for (const call of calls) {
    const { trackingNumberId, trackingNumber } = call;
    if (!trackingNumberId || !trackingNumber || directionOf(call) !== "inbound") continue;
    if (!knownPhoneOf.has(trackingNumberId)) knownPhoneOf.set(trackingNumberId, trackingNumber);
  }
  const oursOf = (call: (typeof calls)[number]): string | null => {
    const { trackingNumberId, trackingNumber, callerNumber } = call;
    if (directionOf(call) === "inbound" || !trackingNumberId) return trackingNumber;
    const known = knownPhoneOf.get(trackingNumberId);
    if (known && callerNumber && digitsOf(callerNumber) === digitsOf(known)) return callerNumber;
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
    // A number is listed under its company, as the companies table names it, or as CallSling did
    // for a company the table doesn't have yet. So is its campaign, unless the table names none:
    // a company the daily read added has none until a call names it (#110).
    const { trackingNumberId } = call;
    const trackingNumber = oursOf(call);
    if (trackingNumberId && trackingNumber) {
      const linkCampaign = link?.campaign_id
        ? { id: link.campaign_id, name: link.campaign_name ?? `Campaign ${link.campaign_id}` }
        : null;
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

// How routing compares phone numbers: phoneMatchDigits, the reading the Leads module tells people
// apart by and Jobs are matched by, so an outbound Message's person is found however our number is
// written (review 4 of #243, F9); a number too short to read, as its digits.
function digitsOf(phoneNumber: string): string {
  return phoneMatchDigits(phoneNumber) ?? phoneNumber.replace(/\D/g, "");
}
