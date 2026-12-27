import { useClientEditor } from "@/ui/use-client-editor";
import { useMe } from "@/ui/me-context";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, Plus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { directory } from "@/functions/directory";
import { APP_NAME } from "@/lib/app-name";
import { initials } from "@/lib/people";
import { rangeSearch } from "@/lib/period";
import { PageHeader } from "@/ui/page";

export const Route = createFileRoute("/_team/clients/")({
  head: () => ({ meta: [{ title: `Clients · ${APP_NAME}` }] }),
  validateSearch: rangeSearch,
  loader: () => directory(),
  component: Clients,
});
const size = 50;
function Clients() {
  const { cards } = Route.useLoaderData();
  const me = useMe();
  const editor = useClientEditor();
  const period = Route.useSearch();
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(0);
  const query = search.trim().toLowerCase();
  const matches = cards.filter(
    (c) =>
      c.name.toLowerCase().includes(query) ||
      c.companies.some((name) => name.toLowerCase().includes(query)),
  );
  const last = Math.max(0, Math.ceil(matches.length / size) - 1);
  const current = Math.min(page, last);
  return (
    <section className="mx-auto max-w-4xl">
      {me.role !== "member" && editor.dialog}
      <PageHeader
        actions={
          me.role !== "member" && (
            <Button aria-haspopup="dialog" onClick={(e) => editor.open(e.currentTarget)}>
              <Plus />
              Add client
            </Button>
          )
        }
        title="Clients"
        description="Choose a business to open its workspace."
      />
      <input
        type="search"
        aria-label="Search clients by business or company"
        placeholder="Search by business or company"
        className="mb-4 h-9 w-full max-w-sm rounded-lg border bg-card px-3 text-sm"
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          setPage(0);
        }}
      />
      {!matches.length && (
        <p role="status">{cards.length ? "No matching clients." : "No clients yet."}</p>
      )}
      <div className="grid gap-3">
        {matches.slice(current * size, (current + 1) * size).map(({ id, name, companies }) => (
          <div
            key={id}
            className="flex items-center gap-3 rounded-2xl border bg-card pr-4 hover:border-primary"
          >
            <Link
              preload={false}
              to="/clients/$clientId/overview"
              params={{ clientId: id }}
              search={period}
              className="flex items-center min-w-0 flex-1 gap-4 p-5 text-sm"
            >
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-lg border bg-muted text-xs"
              >
                {initials(name)}
              </span>
              <div className="min-w-0 flex-1 break-words">
                <strong>{name}</strong>
                <p className="text-muted-foreground">
                  {companies.length
                    ? companies.length + " linked · " + companies.join(", ")
                    : "No linked companies"}
                </p>
              </div>
              <ChevronRight aria-hidden size={16} />
            </Link>
            {me.role !== "member" && (
              <Button
                variant="outline"
                aria-haspopup="dialog"
                aria-label={"Manage " + name}
                onClick={(e) => editor.open(e.currentTarget, { id, name })}
              >
                Manage
              </Button>
            )}
          </div>
        ))}
      </div>
      {last > 0 && (
        <div className="mt-4 flex items-center justify-center gap-4 text-sm">
          <Button variant="outline" disabled={!current} onClick={() => setPage(current - 1)}>
            Previous
          </Button>
          <span>
            Page {current + 1} of {last + 1}
          </span>
          <Button
            variant="outline"
            disabled={current === last}
            onClick={() => setPage(current + 1)}
          >
            Next
          </Button>
        </div>
      )}
    </section>
  );
}
