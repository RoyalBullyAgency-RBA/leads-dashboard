// A Client's view opens on its Leads (#28, #51, #174): one row per person over the last 30 days,
// under the tabs All, Never reached, Needs follow-up and Reached. The picked Source (#32, shared
// with Activity), the tab and the open Lead are kept in the address, so a view can be linked to and
// the back button undoes a choice. What feeds the Client is on its CallSling page.
import { createFileRoute } from "@tanstack/react-router";
import { ClientLeadsView } from "@/components/client-leads";
import { ClientPage } from "@/components/client-page";
import { searchText, withoutDefaults } from "@/lib/search";
import { LEAD_STATES, PERIOD_DAYS, type LeadState } from "@/lib/leads";

export type LeadsSearch = { source?: string; tab?: LeadState; lead?: string };

export const Route = createFileRoute("/_authed/clients/$clientId/")({
  head: () => ({ meta: [{ title: "Leads Dashboard" }] }),
  // A Source is its label, or the phone number of a number with none; a Lead is its phone number.
  // A value the view doesn't know, an old `tab=follow-ups` or `tab=new` among them, falls back to
  // the default when the view is worked out.
  validateSearch: (search: Record<string, unknown>): LeadsSearch => {
    const out: LeadsSearch = {};
    const source = searchText(search["source"]);
    if (source) out.source = source;
    const tab = LEAD_STATES.find((state) => state === search["tab"]);
    if (tab) out.tab = tab;
    const lead = searchText(search["lead"]);
    if (lead) out.lead = lead;
    return out;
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

  return (
    <ClientPage
      session={session}
      clientId={clientId}
      page="leads"
      source={search.source}
      subtitle={`Its Leads, the last ${PERIOD_DAYS} days`}
    >
      {({ routing, view, source }) => {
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
          />
        );
      }}
    </ClientPage>
  );
}
