// The Client switcher in the header, like CallSling's (#26), as a combobox you type into (#174):
// Agency first, then every Client with a connection alphabetically, then the inactive ones in their
// own group. The order stays put while typing: the switcher filters by name itself and keeps
// `switcherClients`' order, since cmdk's own search re-sorts what it keeps. A Client with no connection is reached from the agency Clients page only, and still
// opens by its address. The choice is the address, so a view can be linked to and back works.
import { useNavigate } from "@tanstack/react-router";
import { Building2, Check, ChevronsUpDown } from "lucide-react";
import { useState } from "react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useCallSlingCompanies, useClients } from "@/hooks/use-routing";
import { switcherClients, switcherMatches, type Client } from "@/lib/clients";
import { cn } from "@/lib/utils";

export function ClientSwitcher({ clientId }: { clientId: string | null }) {
  const { data: clients } = useClients();
  const { data: companies } = useCallSlingCompanies();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = clientId ? clients?.find((c) => c.id === clientId) : null;
  const label = clientId ? (current?.name ?? "Client") : "Agency";
  const listed = switcherClients(clients ?? [], companies ?? []);
  const kept = (c: Client) => switcherMatches(c.name, query);
  const active = listed.active.filter(kept);
  const inactive = listed.inactive.filter(kept);
  const showAgency = switcherMatches("Agency", query);

  // Every way the switcher closes goes through here, so the query never outlives it: picking a
  // choice closes it directly, which the popover doesn't report through onOpenChange.
  const show = (next: boolean) => {
    setOpen(next);
    if (!next) setQuery("");
  };
  const go = (id: string | null) => {
    show(false);
    void (id
      ? navigate({ to: "/clients/$clientId", params: { clientId: id } })
      : navigate({ to: "/clients" }));
  };
  const item = (client: Client) => (
    <CommandItem
      key={client.id}
      // The id keeps two Clients of one name apart for cmdk's selection.
      value={`${client.name} ${client.id}`}
      onSelect={() => go(client.id)}
      className={cn("gap-2.5 py-1.5", client.id === clientId && "font-medium")}
    >
      <Badge name={client.name} />
      <span className="min-w-0 flex-1 truncate">{client.name}</span>
      {client.id === clientId && <Check className="size-4 shrink-0" aria-label="Open now" />}
    </CommandItem>
  );

  return (
    <Popover open={open} onOpenChange={show}>
      <PopoverTrigger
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
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 p-0">
        <Command label="Clients" shouldFilter={false}>
          <CommandInput
            placeholder="Type a Client's name…"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList className="max-h-[60vh]">
            <CommandEmpty>No Client by that name.</CommandEmpty>
            {showAgency && (
              <CommandGroup>
                <CommandItem
                  value="Agency"
                  onSelect={() => go(null)}
                  className={cn("gap-2.5 py-1.5", !clientId && "font-medium")}
                >
                  <Badge agency name="Agency" />
                  <span className="min-w-0 flex-1 leading-tight">
                    <span className="block font-semibold">Agency</span>
                    <span className="block text-xs text-zinc-500">Clients and connections</span>
                  </span>
                  {!clientId && <Check className="size-4 shrink-0" aria-label="Open now" />}
                </CommandItem>
              </CommandGroup>
            )}
            {showAgency && active.length + inactive.length > 0 && <CommandSeparator />}
            {active.length > 0 && <CommandGroup heading="Clients">{active.map(item)}</CommandGroup>}
            {inactive.length > 0 && (
              <CommandGroup heading="Inactive" className="opacity-80">
                {inactive.map(item)}
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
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
