// The top bar's switcher between the agency and each client, searchable. Copied from Campaign
// Forge's, minus New client; the scope (period, compare, source) rides along on every switch.
import { useNavigate } from "@tanstack/react-router";
import { Building2, ChevronsUpDown, Search } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

import { CLIENTS, type Client } from "./data";
import { allHealth } from "./metrics";
import { keep, useScope } from "./scope";
import { ClientMark } from "./ui";

const AGENCY = "Agency (all clients)";

function AgencyMark({ size }: { size: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground",
        size === "sm" ? "h-6 w-6" : "h-8 w-8",
      )}
    >
      <Building2 className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} />
    </span>
  );
}

const OPTION = "h-9 w-full justify-start gap-2.5 px-2 text-left font-normal";

export function Switcher({ current }: { current: Client | null }) {
  const navigate = useNavigate();
  const { w, source } = useScope();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const health = new Map(allHealth(w, source).map((h) => [h.client.id, h]));

  const wanted = query.trim().toLowerCase();
  const found = [...CLIENTS]
    .sort((a, b) => a.name.localeCompare(b.name))
    .filter((c) => c.name.toLowerCase().includes(wanted));
  const agencyFound = AGENCY.toLowerCase().includes(wanted);

  const openList = (opened: boolean) => {
    setOpen(opened);
    if (!opened) setQuery("");
  };

  const goTo = (client: Client | null) => {
    openList(false);
    if (!client) return navigate({ to: "/", search: keep as any });
    return navigate({ to: "/clients/$client", params: { client: client.id }, search: keep as any });
  };

  return (
    <Popover open={open} onOpenChange={openList}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className="h-auto w-[15rem] max-w-full justify-start gap-2.5 bg-card py-1.5 pl-1.5 pr-3 text-left font-normal hover:border-ring hover:bg-card hover:text-foreground"
        >
          {current ? <ClientMark name={current.name} size="md" /> : <AgencyMark size="md" />}
          <span className="min-w-0 flex-1 leading-tight">
            <span className="block truncate text-sm font-semibold">
              <span className="sr-only">Switch from </span>
              {current ? current.name : "Agency"}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {current ? current.trade : "All clients"}
            </span>
          </span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" aria-label="Switch to" className="w-80 p-0">
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden />
          <input
            type="text"
            aria-label="Find a client"
            placeholder="Find a client"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div className="max-h-96 overflow-y-auto p-1">
          {agencyFound && (
            <Button variant="ghost" className={OPTION} onClick={() => goTo(null)}>
              <AgencyMark size="sm" />
              {AGENCY}
            </Button>
          )}
          {found.map((client) => {
            const h = health.get(client.id);
            return (
              <Button key={client.id} variant="ghost" className={OPTION} onClick={() => goTo(client)}>
                <ClientMark name={client.name} />
                <span className="min-w-0 flex-1 truncate">{client.name}</span>
                {h?.tier === "never" && (
                  <span className="flex items-center gap-1 text-xs text-attention">
                    <span className="h-1.5 w-1.5 rounded-full bg-attention" aria-hidden />
                    {h.cur.never} never reached
                  </span>
                )}
                {h?.tier === "no-link" && <span className="text-xs text-muted-foreground">Not linked</span>}
              </Button>
            );
          })}
          {!agencyFound && found.length === 0 && (
            <p className="px-2 py-2.5 text-sm text-muted-foreground">No client called &ldquo;{query.trim()}&rdquo;.</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}
