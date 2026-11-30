import { getRouteApi } from "@tanstack/react-router";
import { ClientLeadsView } from "@/components/client-leads";
import { ClientPage } from "@/components/client-page";
import type { LeadsSearch } from "@/lib/client-search";
import { LEAD_STATES, PERIOD_DAYS } from "@/lib/leads";
import { withoutDefaults } from "@/lib/search";

const route = getRouteApi("/_authed/clients/$clientId/");

export function LeadsPage() {
  const { session } = route.useRouteContext();
  const { clientId } = route.useParams();
  const search = route.useSearch();
  const navigate = route.useNavigate();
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
