import { createFileRoute } from "@tanstack/react-router";
import { ClientLeadsView } from "@/components/client-leads";
import { ClientPage } from "@/components/client-page";
import { searchText, withoutDefaults } from "@/lib/search";
import { LEAD_STATES, PERIOD_DAYS, type LeadState } from "@/lib/leads";

export type LeadsSearch = { source?: string; tab?: LeadState; lead?: string };

export const Route = createFileRoute("/_authed/clients/$clientId/")({
  head: () => ({ meta: [{ title: "Leads Dashboard" }] }),
  validateSearch: (search: Record<string, unknown>): LeadsSearch => {
    const out: LeadsSearch = {};
    const source = searchText(search["source"]);
    if (source !== undefined) out.source = source;
    const tab = LEAD_STATES.find((state) => state === search["tab"]);
    if (tab !== undefined) out.tab = tab;
    const lead = searchText(search["lead"]);
    if (lead !== undefined) out.lead = lead;
    return out;
  },
  component: LeadsPage,
});

function LeadsPage() {
  const { session } = Route.useRouteContext();
  const { clientId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (change: { [K in keyof LeadsSearch]?: LeadsSearch[K] | undefined }) => {
    void navigate({
      search: (prev: LeadsSearch) => withoutDefaults<LeadsSearch>({ ...prev, ...change }),
    });
  };

  return (
    <ClientPage
      session={session}
      clientId={clientId}
      page="leads"
      source={search.source}
      subtitle={`Its Leads, the last ${String(PERIOD_DAYS)} days`}
    >
      {({ routing, view, source: chosenSource }) => {
        const chosen =
          search.lead !== undefined && search.lead !== "" ? view.byKey.get(search.lead) : undefined;
        return (
          <ClientLeadsView
            view={view}
            sourceOf={routing.sourceOf}
            source={chosenSource}
            // The router can hand back a value the search check dropped.
            tab={LEAD_STATES.find((state) => state === search.tab) ?? "all"}
            open={chosen ?? view.leads[0]}
            openChosen={chosen !== undefined}
            onSource={(source) => {
              set({ source });
            }}
            onTab={(tab) => {
              set({ tab: tab === "all" ? undefined : tab });
            }}
            onOpen={(lead) => {
              set({ lead: lead.key });
            }}
            onClose={() => {
              set({ lead: undefined });
            }}
          />
        );
      }}
    </ClientPage>
  );
}
