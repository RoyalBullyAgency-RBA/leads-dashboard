import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  allApiRows,
  allDeliveries,
  allRecordings,
  recentDeliveries,
  type StoredApiRow,
} from "@/lib/callsling";
import {
  listCallSlingCompanies,
  listCallSlingNumbers,
  listClients,
  type CallSlingNumber,
} from "@/lib/clients";
import {
  getGlobalSettings,
  listClientContacts,
  listClientDomains,
  listConfigChanges,
  listRingTos,
} from "@/lib/contacts";
import { healthChanges, healthRows } from "@/lib/health";
import { getJobsCrmKeySet } from "@/lib/jobs-crm";
import { listGlobalRecipientsOff, listRecipients } from "@/lib/recipients";
import { routeMessages, type Routing } from "@/lib/routing";

export const queryKeys = {
  clients: ["clients"],
  callslingCompanies: ["callsling_companies"],
  callslingNumbers: ["callsling_numbers"],
  deliveries: ["callsling_deliveries"],
  recentDeliveries: ["callsling_recent_deliveries"],
  apiRows: ["callsling_api_rows"],
  recordings: ["callsling_recordings"],
  clientContacts: ["client_contacts"],
  configChanges: ["config_changes"],
  ringTos: ["facade_phone_ring_tos_by_client"],
  clientDomains: ["client_domains"],
  jobsCrmKeys: ["jobs_crm_keys"],
  globalSettings: ["global_settings"],
  recipients: ["recipients"],
  globalRecipientsOff: ["global_recipients_off"],
  health: ["health"],
  healthChanges: ["health_changes"],
} as const;

const REFRESH_MS = 10_000;
const API_REFRESH_MS = 60_000;

const NO_NUMBERS: CallSlingNumber[] = [];
const NO_API_ROWS: StoredApiRow[] = [];

// The next refresh is the retry.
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

export function useClientContacts() {
  return useQuery({
    queryKey: queryKeys.clientContacts,
    queryFn: listClientContacts,
    retry: false,
  });
}

export function useRingTos() {
  return useQuery({ queryKey: queryKeys.ringTos, queryFn: listRingTos, retry: false });
}

export function useClientDomains() {
  return useQuery({
    queryKey: queryKeys.clientDomains,
    queryFn: listClientDomains,
    retry: false,
  });
}

export function useConfigChanges(clientId: string | null) {
  return useQuery({
    queryKey: [...queryKeys.configChanges, clientId ?? "global"],
    queryFn: () => listConfigChanges(clientId),
    retry: false,
  });
}

export function useJobsCrmKeySet(clientId: string) {
  return useQuery({
    queryKey: [...queryKeys.jobsCrmKeys, clientId],
    queryFn: () => getJobsCrmKeySet(clientId),
    retry: false,
  });
}

export function useGlobalSettings() {
  return useQuery({
    queryKey: queryKeys.globalSettings,
    queryFn: getGlobalSettings,
    retry: false,
  });
}

export function useRecipients() {
  return useQuery({ queryKey: queryKeys.recipients, queryFn: listRecipients, retry: false });
}

export function useGlobalRecipientsOff() {
  return useQuery({
    queryKey: queryKeys.globalRecipientsOff,
    queryFn: listGlobalRecipientsOff,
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

export function useRecentDeliveries() {
  return useQuery({
    queryKey: queryKeys.recentDeliveries,
    queryFn: () => recentDeliveries(),
    refetchInterval: REFRESH_MS,
    retry: false,
  });
}

export function useApiRows() {
  return useQuery({
    queryKey: queryKeys.apiRows,
    queryFn: allApiRows,
    refetchInterval: API_REFRESH_MS,
    retry: false,
  });
}

export function useRecordings() {
  return useQuery({
    queryKey: queryKeys.recordings,
    queryFn: async () => new Map((await allRecordings()).map((r) => [r.call_id, r])),
    refetchInterval: API_REFRESH_MS,
    retry: false,
  });
}

export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: healthRows,
    refetchInterval: REFRESH_MS,
    retry: false,
  });
}

export function useHealthChanges(limit: number) {
  return useQuery({
    queryKey: [...queryKeys.healthChanges, limit],
    queryFn: () => healthChanges(limit),
    refetchInterval: REFRESH_MS,
    placeholderData: (previous) => previous,
    retry: false,
  });
}

// Source labels and API rows failing to load don't hold back the webhook's calls.
export function useRouting(): { routing: Routing | null; error: string | null } {
  const deliveries = useDeliveries();
  const apiRows = useApiRows();
  const companies = useCallSlingCompanies();
  const numbers = useCallSlingNumbers();
  const labels = numbers.data ?? (numbers.error ? NO_NUMBERS : undefined);
  const rows = apiRows.data ?? (apiRows.error ? NO_API_ROWS : undefined);
  const routing = useMemo(
    () =>
      deliveries.data && rows && companies.data && labels
        ? routeMessages({
            deliveries: deliveries.data,
            apiRows: rows,
            companies: companies.data,
            numbers: labels,
          })
        : null,
    [deliveries.data, rows, companies.data, labels],
  );
  const error = deliveries.error ?? apiRows.error ?? companies.error ?? numbers.error;
  return { routing, error: error ? errorMessage(error) : null };
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "message" in error) {
    if (typeof error.message === "string") return error.message;
  }
  return String(error);
}
