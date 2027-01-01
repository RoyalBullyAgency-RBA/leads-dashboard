import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { APP_NAME } from "@/lib/app-name";
import { initials } from "@/lib/people";
import { rangeSearch } from "@/lib/period";
import { agency } from "@/functions/overview";
import { Picker } from "@/ui/period-picker";
import { PageHeader } from "@/ui/page";

import { workspaceCache } from "@/lib/workspace-cache";
export const Route = createFileRoute("/_team/dashboard")({
  head: () => ({ meta: [{ title: `Dashboard · ${APP_NAME}` }] }),
  ...workspaceCache,
  validateSearch: rangeSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => agency({ data: deps }),
  component: Dashboard,
});
function Dashboard() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const active = data.cards.filter((c) => c.metrics.current.coverage !== "absent");
  const total = active.reduce((sum, c) => sum + c.metrics.current.inquiries, 0);
  const sorted = [...data.cards].sort(
    (a, b) =>
      b.metrics.current.inquiries - a.metrics.current.inquiries ||
      b.metrics.current.total - a.metrics.current.total,
  );
  return (
    <section>
      <PageHeader
        title="Overview"
        actions={<Picker agency key={data.period + data.title + data.comparison} data={data} />}
      />
      <div className="mb-5">
        <p className="font-medium">
          <strong className="mr-2 text-4xl tabular-nums">{active.length ? total : "—"}</strong>{" "}
          {total === 1 ? "inquiring contact" : "inquiring contacts"}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {data.period} UTC{data.comparison && " · Compared with " + data.comparison}
        </p>
        <p className="text-sm text-muted-foreground">
          Each person counts once per client. Data available for {active.length} of{" "}
          {data.cards.length} clients.
        </p>
      </div>
      {!sorted.length && <p>No clients yet.</p>}
      <div className="divide-y rounded-xl border bg-card">
        {sorted.map(({ id, name, metrics: { current, previous } }) => {
          const change =
            previous && previous.coverage === "full" && current.coverage === "full"
              ? current.inquiries - previous.inquiries
              : null;
          return (
            <Link
              key={id}
              preload={false}
              to="/clients/$clientId/overview"
              params={{ clientId: id }}
              search={search}
              className="flex items-center gap-3 p-4 hover:bg-muted/60"
            >
              <span
                aria-hidden
                className="hidden size-10 shrink-0 place-items-center rounded-lg bg-muted text-xs sm:grid"
              >
                {initials(name)}
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="break-words font-semibold">{name}</h2>
                {current.coverage !== "absent" && (
                  <p className="text-xs text-muted-foreground">
                    {current.total} {current.total === 1 ? "contact" : "contacts"} · {current.calls}{" "}
                    {current.calls === 1 ? "call" : "calls"}
                    {data.title !== "All time" &&
                      current.coverage === "partial" &&
                      " · Partial data"}
                  </p>
                )}
              </div>
              {current.coverage === "absent" ? (
                <span className="text-sm text-muted-foreground">No data available</span>
              ) : (
                <div className="text-right tabular-nums">
                  <strong>
                    {current.inquiries} {current.inquiries === 1 ? "inquiry" : "inquiries"}
                  </strong>
                  {previous && (
                    <p
                      className={
                        change !== null && change > 0
                          ? "text-xs font-medium text-foreground"
                          : "text-xs text-muted-foreground"
                      }
                    >
                      {change === null
                        ? "No reliable comparison"
                        : change === 0
                          ? "Unchanged"
                          : Math.abs(change) +
                            (change > 0 ? " more " : " fewer ") +
                            (Math.abs(change) === 1 ? "inquiry" : "inquiries")}
                    </p>
                  )}
                </div>
              )}
              <ChevronRight className="size-4 shrink-0" aria-hidden />
            </Link>
          );
        })}
      </div>
    </section>
  );
}
