// Which Client each Message belongs to (#27, "Routing"). A pure function over what is stored: the
// deliveries, read into Messages as before, the CallSling companies with their links, and the
// tracking numbers' Source labels. Nothing is routed by names in code, and nothing is dropped: a
// Message no link claims waits in Unassigned (Stefan, 2026-10-18, #26).
import type { StoredDelivery } from "@/lib/callsling";
import type { CallSlingCompany, CallSlingNumber } from "@/lib/clients";
import { toMessages, type Message, type UnreadDelivery } from "@/lib/messages";

// A campaign seen in a delivery that the companies table doesn't have yet, named as CallSling
// named it in its newest call. The CallSling page lists it as not assigned.
export type UnknownCompany = {
  campaignId: string;
  campaignName: string;
  companyId: string;
  companyName: string;
  messageCount: number;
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
  messageCount: number;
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
  unknownCompanies: UnknownCompany[];
  // Every number seen in a delivery, linked or not, by company name and then phone number. The
  // CallSling page labels them; a number gets its row when its first label is saved.
  numbers: SeenNumber[];
};

// The rare call with no tracking number at all still gets a Source, so it can be filtered too.
const NO_NUMBER = "No tracking number";

export function routeMessages({
  deliveries,
  companies,
  numbers = [],
}: {
  deliveries: StoredDelivery[];
  companies: CallSlingCompany[];
  numbers?: CallSlingNumber[];
}): Routing {
  const { messages, unread } = toMessages(deliveries);
  const linkOf = new Map(companies.map((c) => [c.campaign_id, c]));
  const labelOf = new Map(
    numbers.flatMap((n) => {
      const label = n.source?.trim();
      return label ? [[n.tracking_number_id, label] as const] : [];
    }),
  );
  const byClient = new Map<string, Message[]>();
  const unassigned: Message[] = [];
  const unknown = new Map<string, UnknownCompany>();
  const seenNumbers = new Map<string, SeenNumber>();

  // Messages arrive newest first, so each list stays newest first, and an unknown company and a
  // number are named from their newest call.
  for (const message of messages) {
    const link = linkOf.get(message.campaign.id);
    if (message.trackingNumberId && message.trackingNumber) {
      const seen = seenNumbers.get(message.trackingNumberId) ?? {
        trackingNumberId: message.trackingNumberId,
        phoneNumber: message.trackingNumber,
        source: labelOf.get(message.trackingNumberId) ?? null,
        campaignId: message.campaign.id,
        campaignName: link?.campaign_name ?? message.campaign.name,
        companyName: link?.company_name ?? message.company.name,
        messageCount: 0,
      };
      seen.messageCount++;
      seenNumbers.set(message.trackingNumberId, seen);
    }
    if (link?.client_id) {
      const mine = byClient.get(link.client_id) ?? [];
      mine.push(message);
      byClient.set(link.client_id, mine);
      continue;
    }
    unassigned.push(message);
    if (link) continue;
    const seen = unknown.get(message.campaign.id) ?? {
      campaignId: message.campaign.id,
      campaignName: message.campaign.name,
      companyId: message.company.id,
      companyName: message.company.name,
      messageCount: 0,
    };
    seen.messageCount++;
    unknown.set(message.campaign.id, seen);
  }

  const labelFor = (message: Message) =>
    message.trackingNumberId ? labelOf.get(message.trackingNumberId) : undefined;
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
    unknownCompanies: [...unknown.values()].sort((a, b) =>
      a.companyName.localeCompare(b.companyName),
    ),
    numbers: [...seenNumbers.values()].sort(
      (a, b) =>
        a.companyName.localeCompare(b.companyName) || a.phoneNumber.localeCompare(b.phoneNumber),
    ),
  };
}
