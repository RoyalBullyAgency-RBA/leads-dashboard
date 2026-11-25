// A Client's Activity (#174): every call and text of the last 30 days by day, beside Leads. The
// Source (shared with Leads, story 58), Channel and side are kept in the address; a Message opens
// its Lead on Leads, keeping the Source.
import { createFileRoute } from "@tanstack/react-router";
import { ClientActivityView, type ActivityFilters } from "@/components/client-activity";
import { ClientPage } from "@/components/client-page";
import { CAPTURED_CHANNELS } from "@/lib/channels";
import { searchText, withoutDefaults } from "@/lib/search";
import { PERIOD_DAYS } from "@/lib/leads";

type ActivitySearch = { source?: string } & ActivityFilters;

const SIDES = ["person", "client"] as const;

export const Route = createFileRoute("/_authed/clients/$clientId/activity")({
  head: () => ({ meta: [{ title: "Activity · Leads Dashboard" }] }),
  validateSearch: (search: Record<string, unknown>): ActivitySearch => {
    const out: ActivitySearch = {};
    const source = searchText(search["source"]);
    if (source) out.source = source;
    const channel = CAPTURED_CHANNELS.find((c) => c === search["channel"]);
    if (channel) out.channel = channel;
    const from = SIDES.find((s) => s === search["from"]);
    if (from) out.from = from;
    return out;
  },
  component: ActivityPage,
});

function ActivityPage() {
  const { session } = Route.useRouteContext();
  const { clientId } = Route.useParams();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const set = (change: { [K in keyof ActivitySearch]?: ActivitySearch[K] | undefined }) =>
    void navigate({
      search: (prev: ActivitySearch) => withoutDefaults<ActivitySearch>({ ...prev, ...change }),
    });

  return (
    <ClientPage
      session={session}
      clientId={clientId}
      page="activity"
      source={search.source}
      subtitle={`Every call and text, the last ${PERIOD_DAYS} days`}
    >
      {({ view, source }) => (
        <ClientActivityView
          view={view}
          source={source}
          // Checked again here: the router can hand back a value the search check dropped.
          filters={{
            channel: CAPTURED_CHANNELS.find((c) => c === search.channel),
            from: SIDES.find((s) => s === search.from),
          }}
          onSource={(source) => set({ source })}
          onFilters={(filters) => set(filters)}
          onOpen={(lead) =>
            void navigate({
              to: "/clients/$clientId",
              params: { clientId },
              search: withoutDefaults<{ source?: string; lead?: string }>({ source, lead }),
            })
          }
        />
      )}
    </ClientPage>
  );
}
