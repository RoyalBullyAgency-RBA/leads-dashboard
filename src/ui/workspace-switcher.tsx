import { Link, useMatches, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ChevronsUpDown, Building2 } from "lucide-react";
import { workspaceNames } from "@/functions/overview";
import { workspaceRange } from "@/lib/period";
import { ActionButton } from "./action";

export function WorkspaceSwitcher() {
  const match = useMatches().at(-1);
  const pending = useRouterState({
    select: (s) => s.isLoading && s.location.pathname !== s.resolvedLocation?.pathname,
  });
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const data = match?.loaderData;
  const cards = data && "cards" in data ? data.cards : undefined;
  const names = useQuery({
    queryKey: ["workspaceNames"],
    queryFn: () => workspaceNames(),
    enabled: open && !cards,
    gcTime: 0,
    retry: false,
  });
  if (!match || (!cards && !match.pathname.startsWith("/clients/"))) return null;
  const title = data && "name" in data ? data.name : cards ? "Agency" : "Client unavailable";
  const search = workspaceRange(match.pathname, match.search);
  const leads = match.pathname.endsWith("/leads");
  const clients = (cards ?? names.data ?? []).filter((c) =>
    c.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const style = "block rounded-lg p-2 hover:bg-muted";
  function close() {
    setOpen(false);
    setQuery("");
  }
  return (
    <div
      className="relative text-sm"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) close();
      }}
    >
      <ActionButton
        className="flex w-56 items-center gap-3 rounded-lg border bg-card px-3 py-2 text-left"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span className="sr-only">Switch workspace</span>
        <Building2 aria-hidden size={18} />
        <span className="flex-1 truncate font-semibold">
          {title}
          <span className="block text-xs font-normal text-muted-foreground">
            {cards ? "All clients" : "Client workspace"}
          </span>
        </span>
        <ChevronsUpDown aria-hidden size={16} />
      </ActionButton>
      {pending && (
        <span role="status" className="absolute left-0 top-full rounded bg-background px-2">
          Loading workspace…
        </span>
      )}
      {open && (
        <div className="absolute top-full mt-1 max-h-[65vh] w-64 max-w-[75vw] overflow-auto rounded-xl border bg-popover p-2 shadow-lg">
          <input
            aria-label="Find a client"
            onKeyDown={(e) => {
              if (e.key === "Escape") close();
            }}
            placeholder="Find a client"
            className="mb-1 w-full border-b bg-transparent p-2"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <Link className={style} to="/dashboard" search={search} onClick={close} preload={false}>
            Agency (all clients)
          </Link>
          {!cards && names.isFetching ? (
            <p role="status">Loading clients…</p>
          ) : !cards && names.isError ? (
            <ActionButton onClick={() => names.refetch()}>Retry loading clients</ActionButton>
          ) : clients.length ? (
            clients.map((c) => (
              <Link
                className={style}
                key={c.id}
                to={leads ? "/clients/$clientId/leads" : "/clients/$clientId/overview"}
                params={{ clientId: c.id }}
                search={search}
                onClick={close}
                preload={false}
              >
                {c.name}
              </Link>
            ))
          ) : (
            <p role="status">No clients found</p>
          )}
        </div>
      )}
    </div>
  );
}
