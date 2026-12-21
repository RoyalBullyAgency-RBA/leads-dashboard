import { createFileRoute, Link } from "@tanstack/react-router";
import { leads, periodSearch } from "@/functions/leads";
import { PageHeader } from "@/ui/page";

export const Route = createFileRoute("/_team/clients/$clientId/leads")({
  validateSearch: periodSearch,
  loaderDeps: ({ search }) => search,
  loader: ({ params, deps }) => leads({ data: { ...deps, id: params.clientId } }),
  pendingComponent: () => <p role="status">Loading conversations…</p>,
  component: Leads,
});
function Leads() {
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const page = search.page ?? 0;
  if (!data)
    return (
      <PageHeader title="Client unavailable" description="Check the link or contact your team." />
    );
  return (
    <section>
      <div className="mb-6 font-semibold">{data.name}</div>
      <PageHeader
        title="Leads"
        description={
          <>
            {data.period} UTC ·{" "}
            <span>
              {data.count} {data.count === 1 ? "conversation" : "conversations"}
            </span>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-4 text-sm">
        Last
        {([7, 30, 60] as const).map((days) => (
          <Link
            key={days}
            to="."
            search={{ ...search, days, page: 0 }}
            className={
              (search.days ?? 60) === days ? "font-semibold underline" : "text-muted-foreground"
            }
          >
            {days} days
          </Link>
        ))}
        <Link
          className="ml-auto underline"
          to="."
          search={{ ...search, page: 0, all: !search.all }}
        >
          {search.all ? "Hide" : "Show"} Spam and Other
        </Link>
      </div>
      {!data.rows.length ? (
        <p role="status">
          {!data.total
            ? "No conversations in this period."
            : !data.count
              ? "All conversations are hidden by the Spam and Other filter."
              : "No more conversations."}
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card text-sm">
          <div className="hidden grid-cols-[1fr_1.6fr_1fr] gap-4 p-4 text-xs text-muted-foreground md:grid">
            <span>Contact</span>
            <span>Conversation summary</span>
            <span>Latest activity</span>
          </div>
          {data.rows.map((row) => {
            const known = !row.contact.includes(":");
            const phone = known
              ? row.contact.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3")
              : "Number unavailable";
            const text = row.event_id.startsWith("text:");
            const way = row.outgoing
              ? "Outgoing "
              : /^(incoming|inbound|received)$/i.test(row.direction ?? "")
                ? "Incoming "
                : "";
            return (
              <article
                key={row.contact}
                className="grid gap-3 border-t p-4 wrap-anywhere md:grid-cols-[1fr_1.6fr_1fr] md:gap-4"
              >
                <div>
                  <strong>
                    {row.verdict === "Inquiry"
                      ? "Service request"
                      : known
                        ? "Contact"
                        : text
                          ? "Unknown sender"
                          : "Unknown caller"}
                  </strong>{" "}
                  <span className="rounded-full bg-muted px-2 py-1 text-xs">{row.verdict}</span>
                  <p className="mt-1 text-xs text-muted-foreground">{phone}</p>
                </div>
                <p>{row.summary ?? "No conversation recorded."}</p>
                <div>
                  {way}
                  {text ? "text" : "call"}
                  {row.status && " · " + row.status}
                  <p className="mt-1 text-xs text-muted-foreground">{row.time}</p>
                </div>
              </article>
            );
          })}
        </div>
      )}
      <div className="mt-4 flex justify-between text-sm underline">
        {page > 0 && (
          <Link to="." search={{ ...search, page: page - 1 }}>
            Previous
          </Link>
        )}
        {(page + 1) * 25 < data.count && (
          <Link to="." search={{ ...search, page: page + 1 }}>
            Next
          </Link>
        )}
      </div>
    </section>
  );
}
