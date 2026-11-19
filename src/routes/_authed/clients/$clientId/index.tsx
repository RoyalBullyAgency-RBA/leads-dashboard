// A Client's view opens on its Leads (#28, #51, #174): one row per person over the last 30 days, or
// a range of days, under the tabs All, Never reached, Needs follow-up and Reached. The range (review
// 1 of #239), the picked Source (#32, shared with Activity), the tab and the open Lead are kept in
// the address, so a view can be linked to and the back button undoes a choice. What feeds the
// Client is on its CallSling page.
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMemo } from "react";
import { ClientLeadsView } from "@/components/client-leads";
import { ClientPage } from "@/components/client-page";
import { searchText, withoutDefaults } from "@/lib/search";
import {
  LEAD_STATES,
  PERIOD_DAYS,
  dayLabel,
  heldPeriod,
  periodLabel,
  periodOf,
  type LeadState,
} from "@/lib/leads";
import type { Message } from "@/lib/messages";

// `from` and `to` are Central days, YYYY-MM-DD, and come only together. Every key is set, to
// undefined when the address's value isn't one: the router lays a route's search over the
// address's own, so a key left out would come through unchecked (review 2 of #239, F5).
export type LeadsSearch = {
  from?: string | undefined;
  to?: string | undefined;
  source?: string | undefined;
  tab?: LeadState | undefined;
  lead?: string | undefined;
};

export const Route = createFileRoute("/_authed/clients/$clientId/")({
  head: () => ({ meta: [{ title: "Leads Dashboard" }] }),
  // A Source is its label, or the phone number of a number with none; a Lead is its phone number.
  // A value the view doesn't know, an old `tab=follow-ups` or `tab=new` among them, falls back to
  // the default when the view is worked out.
  validateSearch: (search: Record<string, unknown>): LeadsSearch => {
    const period = periodOf(searchText(search["from"]), searchText(search["to"]));
    return {
      from: period?.from,
      to: period?.to,
      source: searchText(search["source"]),
      tab: LEAD_STATES.find((state) => state === search["tab"]),
      lead: searchText(search["lead"]),
    };
  },
  component: LeadsPage,
});

function LeadsPage() {
  const { session } = Route.useRouteContext();
  const { clientId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  // A choice set back to its default leaves the address.
  const set = (change: { [K in keyof LeadsSearch]?: LeadsSearch[K] | undefined }) =>
    void navigate({
      search: (prev: LeadsSearch) => withoutDefaults<LeadsSearch>({ ...prev, ...change }),
    });
  const period = useMemo(
    () => (search.from && search.to ? { from: search.from, to: search.to } : undefined),
    [search.from, search.to],
  );

  return (
    <ClientPage
      session={session}
      clientId={clientId}
      page="leads"
      source={search.source}
      period={period}
      subtitle={`Its Leads, ${period ? periodLabel(period) : `the last ${PERIOD_DAYS} days`}`}
    >
      {({ routing, view, source, messages }) => {
        // A Lead opened from Activity may be of another Source than the one picked.
        const chosen = search.lead ? view.byKey.get(search.lead) : undefined;
        return (
          <ClientLeadsView
            view={view}
            sourceOf={routing.sourceOf}
            source={source}
            // The router can hand back a value the search check dropped, such as an old
            // `tab=follow-ups`, so the tab is checked again here.
            tab={LEAD_STATES.find((state) => state === search.tab) ?? "all"}
            open={chosen ?? view.leads[0]}
            openChosen={chosen !== undefined}
            onSource={(source) => set({ source })}
            onTab={(tab) => set({ tab: tab === "all" ? undefined : tab })}
            onOpen={(lead) => set({ lead: lead.key })}
            onClose={() => set({ lead: undefined })}
            onPeriod={(period) => set({ from: period?.from, to: period?.to })}
            emptyNote={<HeldNote messages={messages} />}
          />
        );
      }}
    </ClientPage>
  );
}

// Under a list with nobody in the period: the days this Client's calls and texts run over, linked
// as a range, so a Client whose calls are all older (Oak Point's, from 2025) is found.
function HeldNote({ messages }: { messages: Message[] }) {
  const held = heldPeriod(messages);
  if (!held) return null;
  const n = messages.length;
  return (
    <p>
      The app holds {n} {n === 1 ? "call or text" : "calls and texts"} for it,{" "}
      {held.from === held.to
        ? `on ${dayLabel(held.from)}`
        : `from ${dayLabel(held.from)} to ${dayLabel(held.to)}`}
      .{" "}
      <Link
        from={Route.fullPath}
        to="."
        search={(prev) => ({ ...prev, ...held })}
        className="font-medium text-zinc-700 underline underline-offset-2 hover:text-zinc-900"
      >
        Show {n === 1 ? "it" : "them"}
      </Link>
    </p>
  );
}
