import { useCatalog } from "@/ui/use-catalog";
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
  const { cards, unlinked } = Route.useLoaderData();
  const me = useMe();
  const editor = useClientEditor();
  const [pool, setPool] = useState(false);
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
  if (pool && me.role !== "member") return <Unlinked back={() => setPool(false)} />;
  return (
    <section>
      {me.role !== "member" && editor.dialog}
      <PageHeader
        actions={
          me.role !== "member" && (
            <div className="flex flex-wrap gap-2">
              <Button aria-haspopup="dialog" onClick={(e) => editor.open(e.currentTarget)}>
                <Plus />
                Add client
              </Button>
            </div>
          )
        }
        title="Clients"
        description="Choose a business to open its workspace."
      />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <input
          type="search"
          aria-label="Search clients by business or company"
          placeholder="Search by business or company"
          className="h-9 w-full max-w-sm rounded-lg border bg-card px-3 text-sm"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(0);
          }}
        />
        {me.role !== "member" && (
          <Button variant="ghost" onClick={() => setPool(true)}>
            Unlinked companies ({unlinked})<ChevronRight aria-hidden />
          </Button>
        )}
      </div>
      {!matches.length && (
        <p role="status">{cards.length ? "No matching clients." : "No clients yet."}</p>
      )}
      <div className={matches.length ? "divide-y rounded-xl border bg-card" : undefined}>
        {matches.slice(current * size, (current + 1) * size).map(({ id, name, companies }) => (
          <div key={id} className="flex items-center gap-2 pr-4 hover:bg-muted/50">
            <Link
              preload={false}
              to="/clients/$clientId/overview"
              params={{ clientId: id }}
              search={period}
              className="flex items-center min-w-0 flex-1 gap-4 p-5"
            >
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-lg border bg-muted text-xs"
              >
                {initials(name)}
              </span>
              <div className="min-w-0 flex-1 break-words">
                <strong>{name}</strong>
                <p className="text-sm text-muted-foreground">
                  {companies.length
                    ? companies.length + " linked · " + companies.join(", ")
                    : "No linked companies"}
                </p>
              </div>
              <ChevronRight aria-hidden size={16} />
            </Link>
            {me.role !== "member" && (
              <Button
                size="sm"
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

function Unlinked({ back }: { back: () => void }) {
  const { cards } = Route.useLoaderData();
  const editor = useClientEditor();
  const catalog = useCatalog();
  const rows = catalog.data?.filter((c) => c.workspace === null);
  return (
    <section className="mx-auto max-w-4xl">
      {editor.dialog}
      <PageHeader
        title="Unlinked companies"
        description="Review CallSling history before linking a company to a new or existing client."
        actions={
          <Button variant="outline" onClick={back}>
            Clients
          </Button>
        }
      />
      {catalog.isFetching ? (
        <p role="status">Loading companies…</p>
      ) : catalog.isError ? (
        <Button onClick={() => catalog.refetch()}>Retry loading companies</Button>
      ) : !rows?.length ? (
        <p role="status">No unlinked companies.</p>
      ) : (
        <div className="divide-y rounded-2xl border bg-card">
          {rows.map(({ company, version, name, numbers, calls, texts }) => (
            <div key={company} className="flex items-center justify-between gap-3 p-5 text-sm">
              <div className="min-w-0 break-words">
                <strong>{name}</strong>
                <p className="text-muted-foreground">
                  {numbers.map((n) => n.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3") + " · ")}
                  {calls} {calls === 1 ? "call" : "calls"} · {texts}{" "}
                  {texts === 1 ? "text" : "texts"}
                </p>
              </div>
              <Button
                variant="outline"
                aria-haspopup="dialog"
                onClick={(e) =>
                  editor.assign(e.currentTarget, { company, version, name, clients: cards })
                }
              >
                Link to client
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
