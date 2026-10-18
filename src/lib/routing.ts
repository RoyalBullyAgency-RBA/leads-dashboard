// Which Client each Message belongs to (#27, "Routing"). A pure function over what is stored: the
// deliveries, read into Messages as before, and the CallSling companies with their links. Nothing
// is routed by names in code, and nothing is dropped: a Message no link claims waits in
// Unassigned (Stefan, 2026-10-18, #26).
import type { StoredDelivery } from "@/lib/callsling";
import type { CallSlingCompany } from "@/lib/clients";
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

export type Routing = {
  // A Client's Messages, newest first; none for a Client nothing is linked to.
  messagesFor: (clientId: string) => Message[];
  // Messages from a company not linked to a Client, and deliveries the app couldn't read.
  unassigned: { messages: Message[]; unread: UnreadDelivery[] };
  unknownCompanies: UnknownCompany[];
};

export function routeMessages({
  deliveries,
  companies,
}: {
  deliveries: StoredDelivery[];
  companies: CallSlingCompany[];
}): Routing {
  const { messages, unread } = toMessages(deliveries);
  const linkOf = new Map(companies.map((c) => [c.campaign_id, c]));
  const byClient = new Map<string, Message[]>();
  const unassigned: Message[] = [];
  const unknown = new Map<string, UnknownCompany>();

  // Messages arrive newest first, so each list stays newest first and an unknown company is
  // named from its newest call.
  for (const message of messages) {
    const link = linkOf.get(message.campaign.id);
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

  return {
    messagesFor: (clientId) => byClient.get(clientId) ?? [],
    unassigned: { messages: unassigned, unread },
    unknownCompanies: [...unknown.values()].sort((a, b) =>
      a.companyName.localeCompare(b.companyName),
    ),
  };
}
