// The stored data every signed-in page shares, read once through React Query so the shell and the
// page don't each fetch it. Pages that show Messages refresh every 10 seconds, as before (#23);
// Clients and links reload when a change made in the app invalidates their key (#27, "Refresh").
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { allDeliveries } from "@/lib/callsling";
import { listCallSlingCompanies, listClients } from "@/lib/clients";
import { routeMessages, type Routing } from "@/lib/routing";

export const queryKeys = {
  clients: ["clients"],
  callslingCompanies: ["callsling_companies"],
  deliveries: ["callsling_deliveries"],
} as const;

const REFRESH_MS = 10_000;

// A failed read isn't retried at once: the next refresh is the retry, and the page says it
// couldn't load or refresh in the meantime.
export function useClients() {
  return useQuery({ queryKey: queryKeys.clients, queryFn: listClients, retry: false });
}

export function useCallSlingCompanies() {
  return useQuery({
    queryKey: queryKeys.callslingCompanies,
    queryFn: listCallSlingCompanies,
    retry: false,
  });
}

export function useDeliveries() {
  return useQuery({
    queryKey: queryKeys.deliveries,
    queryFn: allDeliveries,
    refetchInterval: REFRESH_MS,
    retry: false,
  });
}

// Every Message routed to its Client. `routing` is null until the deliveries and the links have
// both loaded once; `error` is the latest failure, shown over whatever was loaded before.
export function useRouting(): { routing: Routing | null; error: string | null } {
  const deliveries = useDeliveries();
  const companies = useCallSlingCompanies();
  const routing = useMemo(
    () =>
      deliveries.data && companies.data
        ? routeMessages({ deliveries: deliveries.data, companies: companies.data })
        : null,
    [deliveries.data, companies.data],
  );
  const error = deliveries.error ?? companies.error;
  return { routing, error: error ? errorMessage(error) : null };
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" ? message : String(error);
}
