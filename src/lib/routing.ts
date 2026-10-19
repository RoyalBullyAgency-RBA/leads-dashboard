// Which Client each Message belongs to (#27, "Routing"). A pure function over what is stored: the
// deliveries, read into Messages as before, the CallSling companies with their links, and the
// tracking numbers' Source labels. Nothing is routed by names in code, and nothing is dropped: a
// Message no link claims waits in Unassigned (Stefan, 2026-10-18, #26).
import type { CallSlingImport, CallSlingImportRow, StoredDelivery } from "@/lib/callsling";
import type { CallSlingCompany, CallSlingNumber } from "@/lib/clients";
import {
  e164,
  newerFirst,
  readCallFields,
  toMessages,
  type Message,
  type UnreadDelivery,
} from "@/lib/messages";

// A campaign seen in a delivery that the companies table doesn't have yet, named as CallSling
// named it in its newest call. The CallSling page lists it as not assigned.
export type UnknownCompany = {
  campaignId: string;
  campaignName: string;
  companyId: string;
  companyName: string;
  // The calls whose deliveries name it, each once however often CallSling sent it.
  callCount: number;
};

// Where a Client's calls come from (#32): a tracking number's Source label, shared by every number
// with that label, or the phone number itself while it has none (#27, story 27).
export type Source = { name: string; labelled: boolean; count: number };

// A tracking number seen in a delivery, with its saved Source label if it has one. Its phone
// number and campaign are from its newest call, and the company is named as the companies table
// names it, or as CallSling did for a company the table doesn't have yet.
export type SeenNumber = {
  trackingNumberId: string;
  phoneNumber: string;
  source: string | null;
  campaignId: string;
  campaignName: string;
  companyName: string;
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
};

// The rare call with no tracking number at all still gets a Source, so it can be filtered too.
const NO_NUMBER = "No tracking number";

export function routeMessages({
  deliveries,
  companies,
  numbers = [],
  imports = [],
  importRows = [],
}: {
  deliveries: StoredDelivery[];
  companies: CallSlingCompany[];
  numbers?: CallSlingNumber[];
  // Call Reports imports (#43), live and removed, and their rows: a live import's calls are
  // Messages like the webhook's.
  imports?: CallSlingImport[];
  importRows?: CallSlingImportRow[];
}): Routing {
  const { messages, unread } = toMessages(deliveries, { imports, rows: importRows, companies });
  const linkOf = new Map(companies.map((c) => [c.campaign_id, c]));
  const labelOf = new Map(
    numbers.flatMap((n) => {
      const label = n.source?.trim();
      return label ? [[n.tracking_number_id, label] as const] : [];
    }),
  );
  // A label is saved against CallSling's tracking number ID. An imported call has no ID, so its
  // label is found through the number itself, unless numbers sharing that phone number disagree.
  const labelByPhone = new Map<string, string | null>();
  for (const n of numbers) {
    const label = n.source?.trim();
    const phone = e164(n.phone_number);
    if (!label || !phone) continue;
    const held = labelByPhone.get(phone);
    labelByPhone.set(phone, held === undefined || held === label ? label : null);
  }
  const byClient = new Map<string, Message[]>();
  const unassigned: Message[] = [];

  // Messages arrive newest first, so each list stays newest first.
  for (const message of messages) {
    const clientId = linkOf.get(message.campaign.id)?.client_id;
    if (clientId) {
      const mine = byClient.get(clientId) ?? [];
      mine.push(message);
      byClient.set(clientId, mine);
    } else {
      unassigned.push(message);
    }
  }

  const { unknownCompanies, seenNumbers } = discover(deliveries, linkOf, labelOf);

  const labelFor = (message: Message) =>
    (message.trackingNumberId ? labelOf.get(message.trackingNumberId) : undefined) ??
    labelByPhone.get(e164(message.trackingNumber) ?? "") ??
    undefined;
  const sourceOf = (message: Message) => labelFor(message) ?? message.trackingNumber ?? NO_NUMBER;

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
    unassigned: { messages: unassigned, unread },
    unknownCompanies: unknownCompanies.sort((a, b) => a.companyName.localeCompare(b.companyName)),
    numbers: seenNumbers.sort(
      (a, b) =>
        a.companyName.localeCompare(b.companyName) || a.phoneNumber.localeCompare(b.phoneNumber),
    ),
  };
}

// Unknown companies and tracking numbers, from every call delivery that names them. A call is
// counted once however many deliveries CallSling sent of it; a delivery with no call ID counts as
// a call of its own. Each is named from its newest delivery.
function discover(
  deliveries: StoredDelivery[],
  linkOf: Map<string, CallSlingCompany>,
  labelOf: Map<string, string>,
) {
  const calls = deliveries
    .flatMap((delivery) => {
      const fields = readCallFields(delivery);
      return fields ? [{ ...fields, delivery }] : [];
    })
    .sort(
      (a, b) =>
        b.at.getTime() - a.at.getTime() ||
        newerFirst(a.delivery.received_at, b.delivery.received_at),
    );
  const unknown = new Map<string, { found: UnknownCompany; calls: Set<string> }>();
  const numbers = new Map<string, { found: SeenNumber; calls: Set<string> }>();

  for (const call of calls) {
    const { campaign, company } = call;
    if (!campaign) continue;
    const callKey = call.callKey ?? `delivery:${call.delivery.id}`;
    const link = linkOf.get(campaign.id);
    if (!link && company) {
      const seen = unknown.get(campaign.id) ?? {
        found: {
          campaignId: campaign.id,
          campaignName: campaign.name,
          companyId: company.id,
          companyName: company.name,
          callCount: 0,
        },
        calls: new Set(),
      };
      seen.calls.add(callKey);
      unknown.set(campaign.id, seen);
    }
    // A number is listed under its company, as the companies table names it, or as CallSling did
    // for a company the table doesn't have yet.
    const { trackingNumberId, trackingNumber } = call;
    const companyName = link?.company_name ?? company?.name;
    if (trackingNumberId && trackingNumber && companyName) {
      const seen = numbers.get(trackingNumberId) ?? {
        found: {
          trackingNumberId,
          phoneNumber: trackingNumber,
          source: labelOf.get(trackingNumberId) ?? null,
          campaignId: campaign.id,
          campaignName: link?.campaign_name ?? campaign.name,
          companyName,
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
