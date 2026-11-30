import { getRouteApi } from "@tanstack/react-router";
import { ClientActivityView } from "@/components/client-activity";
import { ClientPage } from "@/components/client-page";
import { CAPTURED_CHANNELS } from "@/lib/channels";
import { SIDES, type ActivitySearch } from "@/lib/client-search";
import { PERIOD_DAYS } from "@/lib/leads";
import { withoutDefaults } from "@/lib/search";

const route = getRouteApi("/_authed/clients/$clientId/activity");

export function ActivityPage() {
  const { session } = route.useRouteContext();
  const { clientId } = route.useParams();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const set = (change: { [K in keyof ActivitySearch]?: ActivitySearch[K] | undefined }) => {
    void navigate({
      search: (prev: ActivitySearch) => withoutDefaults<ActivitySearch>({ ...prev, ...change }),
    });
  };

  return (
    <ClientPage
      session={session}
      clientId={clientId}
      page="activity"
      source={search.source}
      subtitle={`Every call and text, the last ${String(PERIOD_DAYS)} days`}
    >
      {({ view, source: chosenSource }) => (
        <ClientActivityView
          view={view}
          source={chosenSource}
          // The router can hand back a value the search check dropped.
          filters={{
            channel: CAPTURED_CHANNELS.find((c) => c === search.channel),
            from: SIDES.find((s) => s === search.from),
          }}
          onSource={(source) => {
            set({ source });
          }}
          onFilters={(filters) => {
            set(filters);
          }}
          onOpen={(lead) => {
            void navigate({
              to: "/clients/$clientId",
              params: { clientId },
              search: withoutDefaults<{ source?: string; lead?: string }>({
                source: chosenSource,
                lead,
              }),
            });
          }}
        />
      )}
    </ClientPage>
  );
}
