// The Client switcher in the header, like CallSling's (#26): Agency first, then every Client
// alphabetically. The choice is the address, so a view can be linked to and back works.
import { Link } from "@tanstack/react-router";
import { Building2, ChevronsUpDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useClients } from "@/hooks/use-routing";
import type { Client } from "@/lib/clients";
import { cn } from "@/lib/utils";

export function ClientSwitcher({ clientId }: { clientId: string | null }) {
  const { data: clients } = useClients();
  const current = clientId ? clients?.find((c) => c.id === clientId) : null;
  const label = clientId ? (current?.name ?? "Client") : "Agency";

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`Switch Client (now ${label})`}
        className="flex min-w-0 max-w-full items-center gap-2.5 rounded-lg border border-zinc-200 bg-white py-1.5 pl-1.5 pr-3 text-left hover:bg-zinc-50 data-[state=open]:bg-zinc-50"
      >
        <Badge agency={!clientId} name={label} />
        <span className="min-w-0 leading-tight">
          <span className="block truncate text-sm font-semibold">{label}</span>
          <span className="block text-xs text-zinc-500">
            {clientId ? "Client" : "Setup and connections"}
          </span>
        </span>
        <ChevronsUpDown className="ml-1 size-4 shrink-0 text-zinc-400" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[70vh] w-72 overflow-y-auto p-1.5">
        <DropdownMenuItem asChild className={cn("gap-2.5 py-1.5", !clientId && "bg-zinc-100")}>
          <Link to="/clients">
            <Badge agency name="Agency" />
            <span className="leading-tight">
              <span className="block font-semibold">Agency</span>
              <span className="block text-xs text-zinc-500">Clients and connections</span>
            </span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuLabel className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
          Clients
        </DropdownMenuLabel>
        {(clients ?? []).map((client: Client) => (
          <DropdownMenuItem
            key={client.id}
            asChild
            className={cn("gap-2.5 py-1.5", client.id === clientId && "bg-zinc-100 font-medium")}
          >
            <Link to="/clients/$clientId" params={{ clientId: client.id }}>
              <Badge name={client.name} />
              <span className="truncate">{client.name}</span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function Badge({ agency, name }: { agency?: boolean; name: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-8 shrink-0 items-center justify-center rounded-md text-xs font-semibold",
        agency ? "bg-zinc-900 text-white" : "bg-zinc-200 text-zinc-700",
      )}
    >
      {agency ? <Building2 className="size-4" /> : initials(name)}
    </span>
  );
}

function initials(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9 ]/g, " ")
    .split(" ")
    .filter(Boolean);
  return ((words[0]?.[0] ?? "?") + (words[1]?.[0] ?? "")).toUpperCase();
}
