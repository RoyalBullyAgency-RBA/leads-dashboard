import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight } from "lucide-react";
import { APP_NAME } from "@/lib/app-name";
import { initials } from "@/lib/people";
import { rangeSearch } from "@/lib/period";
import { agency } from "@/functions/overview";
import { Picker } from "@/ui/period-picker";
import { PageHeader } from "@/ui/page";

export const Route = createFileRoute("/_team/dashboard")({
  head: () => ({ meta: [{ title: `Dashboard · ${APP_NAME}` }] }),
  validateSearch: rangeSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ deps }) => agency({ data: deps }),
  component: Dashboard,
});
function Dashboard() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  return (
    <section>
      <PageHeader
        title="Overview"
        description="Tracked activity by client. Select a business to inspect its conversations."
      />
      <div className="mb-4 w-fit">
        <Picker agency key={data.period + data.title + data.comparison} data={data} />
      </div>
      {!data.cards.length && <p>No clients yet.</p>}
      <div className="grid gap-4">
        {data.cards.map(({ id, name, metrics: { current, previous } }) => (
          <Link
            key={id}
            preload={false}
            to="/clients/$clientId/overview"
            params={{ clientId: id }}
            search={search}
            className="rounded-xl border bg-card p-5 hover:border-teal-600/60 sm:p-6"
          >
            <div className="flex items-center gap-3 border-b pb-4">
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-lg border bg-muted text-xs"
              >
                {initials(name)}
              </span>
              <div className="min-w-0 flex-1">
                <strong className="break-words">{name}</strong>
                <p className="text-xs text-muted-foreground">
                  {data.period} UTC · {current.coverage} coverage{" "}
                  {previous && (
                    <>
                      {" "}
                      · Compared with {data.comparison} · {previous.coverage} coverage
                    </>
                  )}
                </p>
              </div>
              <ChevronRight className="size-4" aria-hidden />
            </div>
            <div className="grid grid-cols-3 gap-2 pt-4">
              {(
                [
                  ["total", "Contacts"],
                  ["inquiries", "Inquiries"],
                  ["calls", "Calls"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="text-xs text-muted-foreground">
                  {label}
                  <strong className="block text-2xl font-semibold tabular-nums text-foreground">
                    {current[key]}
                  </strong>
                  {previous &&
                    (previous.coverage === "absent"
                      ? "No prior history"
                      : previous[key] + " previous")}
                </div>
              ))}
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
