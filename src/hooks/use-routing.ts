// The stored data every signed-in page shares, read once through React Query so the shell and the
// page don't each fetch it. Pages that show Messages refresh every 10 seconds, as before (#23);
// Clients and links reload when a change made in the app invalidates their key (#27, "Refresh").
import { useQueries, useQuery, type UseQueryResult } from "@tanstack/react-query";
import { useMemo, useRef } from "react";
import {
  allDeliveries,
  listImportRows,
  listImports,
  type CallSlingImport,
  type CallSlingImportRow,
} from "@/lib/callsling";
import {
  listCallSlingCompanies,
  listCallSlingNumbers,
  listClients,
  type CallSlingNumber,
} from "@/lib/clients";
import { routeMessages, type Routing } from "@/lib/routing";

export const queryKeys = {
  clients: ["clients"],
  callslingCompanies: ["callsling_companies"],
  callslingNumbers: ["callsling_numbers"],
  deliveries: ["callsling_deliveries"],
  callslingImports: ["callsling_imports"],
  callslingImportRows: ["callsling_import_rows"],
} as const;

const REFRESH_MS = 10_000;

const NO_NUMBERS: CallSlingNumber[] = [];
const NO_IMPORTS: CallSlingImport[] = [];
const NO_ROWS: CallSlingImportRow[] = [];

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

export function useCallSlingNumbers() {
  return useQuery({
    queryKey: queryKeys.callslingNumbers,
    queryFn: listCallSlingNumbers,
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

// The Call Reports imports (#43), checked as often as the deliveries, so an upload or a removal
// made elsewhere shows up too. An upload on this page refreshes them at once.
export function useCallSlingImports() {
  return useQuery({
    queryKey: queryKeys.callslingImports,
    queryFn: listImports,
    refetchInterval: REFRESH_MS,
    retry: false,
  });
}

// The rows of every live import, each import read once: its rows never change.
function useLiveImportRows(imports: CallSlingImport[] | undefined) {
  return useQueries({
    queries: (imports ?? NO_IMPORTS)
      .filter((upload) => !upload.removed_at)
      .map((upload) => ({
        queryKey: [...queryKeys.callslingImportRows, upload.id],
        queryFn: () => listImportRows(upload.id),
        staleTime: Infinity,
        retry: false,
      })),
    combine: combineRows,
  });
}

// Outside the component, so React Query keeps the combined rows while no import's rows change.
function combineRows(results: UseQueryResult<CallSlingImportRow[]>[]) {
  return {
    rows: results.flatMap((r) => r.data ?? NO_ROWS),
    loading: results.some((r) => r.isPending && !r.error),
    error: results.find((r) => r.error)?.error ?? null,
  };
}

// Every Message routed to its Client. `routing` is null until the deliveries and the links have
// both loaded once; `error` is the latest failure, shown over whatever was loaded before. Source
// labels don't hold routing up: if they can't be read, every number stands for itself and the
// error is shown. Imports don't either: if they can't be read, the webhook's calls are shown
// without them, with the error.
export function useRouting(): { routing: Routing | null; error: string | null } {
  const deliveries = useDeliveries();
  const companies = useCallSlingCompanies();
  const numbers = useCallSlingNumbers();
  const imports = useCallSlingImports();
  const importRows = useLiveImportRows(imports.data);
  const labels = numbers.data ?? (numbers.error ? NO_NUMBERS : undefined);
  const importsRead = imports.data ?? (imports.error ? NO_IMPORTS : undefined);
  // The first time, the imported calls are waited for, so counts don't jump. After that a new
  // import's rows join the views once they have loaded.
  const rowsLoaded = useRef(false);
  if (importsRead && !importRows.loading) rowsLoaded.current = true;
  const rowsRead = rowsLoaded.current ? importRows.rows : undefined;
  const routing = useMemo(
    () =>
      deliveries.data && companies.data && labels && importsRead && rowsRead
        ? routeMessages({
            deliveries: deliveries.data,
            companies: companies.data,
            numbers: labels,
            imports: importsRead,
            importRows: rowsRead,
          })
        : null,
    [deliveries.data, companies.data, labels, importsRead, rowsRead],
  );
  const error =
    deliveries.error ?? companies.error ?? numbers.error ?? imports.error ?? importRows.error;
  return { routing, error: error ? errorMessage(error) : null };
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" ? message : String(error);
}
