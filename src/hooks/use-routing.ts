// The stored data every signed-in page shares, read once through React Query so the shell and the
// page don't each fetch it. Pages that show Messages refresh every 10 seconds, as before (#23);
// Clients and links reload when a change made in the app invalidates their key (#27, "Refresh").
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  RECORDING_ADDRESS_SECONDS,
  allApiRows,
  allDeliveries,
  allRecordings,
  recordingAddress,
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
import { listWhereShown, type WhereShownRow } from "@/lib/where-shown";

export const queryKeys = {
  clients: ["clients"],
  callslingCompanies: ["callsling_companies"],
  callslingNumbers: ["callsling_numbers"],
  deliveries: ["callsling_deliveries"],
  apiRows: ["callsling_api_rows"],
  recordings: ["callsling_recordings"],
  clientContacts: ["client_contacts"],
  configChanges: ["config_changes"],
  ringTos: ["facade_phone_ring_tos_by_client"],
  clientDomains: ["client_domains"],
  whereShown: ["where_shown"],
  jobsCrmKeys: ["jobs_crm_keys"],
  globalSettings: ["global_settings"],
  recipients: ["recipients"],
  globalRecipientsOff: ["global_recipients_off"],
  health: ["health"],
  healthChanges: ["health_changes"],
} as const;

const REFRESH_MS = 10_000;
// API rows change only when the history is loaded or the sync runs (every 15 minutes, #69).
const API_REFRESH_MS = 60_000;

const NO_NUMBERS: CallSlingNumber[] = [];
const NOWHERE: WhereShownRow[] = [];
const NO_API_ROWS: StoredApiRow[] = [];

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

// The contacts read from our servers, which only Claude's data step changes (#53, #122), and the
// Own emails and Own phones typed on the config page (#108), which reload after each change there.
export function useClientContacts() {
  return useQuery({
    queryKey: queryKeys.clientContacts,
    queryFn: listClientContacts,
    retry: false,
  });
}

// Each Facade phone the database gives a Client, with where it rings, typed on the config page
// (#113); it reloads after each change there.
export function useRingTos() {
  return useQuery({ queryKey: queryKeys.ringTos, queryFn: listRingTos, retry: false });
}

// Every Client's domains (#111), which reload after each change on a config page.
export function useClientDomains() {
  return useQuery({
    queryKey: queryKeys.clientDomains,
    queryFn: listClientDomains,
    retry: false,
  });
}

// A Client's History (#108), or Global's for null (#115), newest first; it reloads after each
// change made in the app.
export function useConfigChanges(clientId: string | null) {
  return useQuery({
    queryKey: [...queryKeys.configChanges, clientId ?? "global"],
    queryFn: () => listConfigChanges(clientId),
    retry: false,
  });
}

// Where every Facade phone is shown (#112), its Source; it reloads after each change on a config
// page.
export function useWhereShown() {
  return useQuery({ queryKey: queryKeys.whereShown, queryFn: listWhereShown, retry: false });
}

// When a Client's Jobs CRM key was set and by whom, or null for none (#118); never the key.
export function useJobsCrmKeySet(clientId: string) {
  return useQuery({
    queryKey: [...queryKeys.jobsCrmKeys, clientId],
    queryFn: () => getJobsCrmKeySet(clientId),
    retry: false,
  });
}

// The Global settings, read with the contacts (#56, #122); null before they are read.
export function useGlobalSettings() {
  return useQuery({
    queryKey: queryKeys.globalSettings,
    queryFn: getGlobalSettings,
    retry: false,
  });
}

// Every recipient, a Client's and Global's (#115, #116); they reload after each change in the app.
export function useRecipients() {
  return useQuery({ queryKey: queryKeys.recipients, queryFn: listRecipients, retry: false });
}

// Each Global recipient switched off for one Client (#116); they reload after each switch.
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

export function useApiRows() {
  return useQuery({
    queryKey: queryKeys.apiRows,
    queryFn: allApiRows,
    refetchInterval: API_REFRESH_MS,
    retry: false,
  });
}

// Each call's recording state (#71), by call ID. The download step runs every 5 minutes.
export function useRecordings() {
  return useQuery({
    queryKey: queryKeys.recordings,
    queryFn: async () => new Map((await allRecordings()).map((r) => [r.call_id, r])),
    refetchInterval: API_REFRESH_MS,
    retry: false,
  });
}

// Health's rows (#96), shared by its page and the menus, re-read every 10 seconds.
export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: healthRows,
    refetchInterval: REFRESH_MS,
    retry: false,
  });
}

// Health's latest `limit` changes, newest first, re-read with the rows.
export function useHealthChanges(limit: number) {
  return useQuery({
    queryKey: [...queryKeys.healthChanges, limit],
    queryFn: () => healthChanges(limit),
    refetchInterval: REFRESH_MS,
    placeholderData: (previous) => previous,
    retry: false,
  });
}

// Where a kept recording plays from. A new address would restart a recording mid-listen, so one
// is fetched only when the Lead is opened after the last has nearly run out, never while it shows.
export function useRecordingAddress(callId: string | null) {
  return useQuery({
    queryKey: [...queryKeys.recordings, "address", callId],
    queryFn: () => recordingAddress(callId!),
    enabled: callId !== null,
    staleTime: (RECORDING_ADDRESS_SECONDS - 3600) * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
  });
}

// Every Message routed to its Client. `routing` is null until the deliveries and the links have
// both loaded once; `error` is the latest failure, shown over whatever was loaded before. The
// numbers don't hold routing up: if they can't be read, an API call's company is only CallSling's
// and the error is shown. Nor do where numbers are shown (#112): if they can't be read, every
// number stands for itself and the error is shown. Nor do API rows: if they can't be read, the webhook's calls still show, with the
// error.
export function useRouting(): { routing: Routing | null; error: string | null } {
  const deliveries = useDeliveries();
  const apiRows = useApiRows();
  const companies = useCallSlingCompanies();
  const numbers = useCallSlingNumbers();
  const shown = useWhereShown();
  const labels = numbers.data ?? (numbers.error ? NO_NUMBERS : undefined);
  const places = shown.data ?? (shown.error ? NOWHERE : undefined);
  const rows = apiRows.data ?? (apiRows.error ? NO_API_ROWS : undefined);
  const routing = useMemo(
    () =>
      deliveries.data && rows && companies.data && labels && places
        ? routeMessages({
            deliveries: deliveries.data,
            apiRows: rows,
            companies: companies.data,
            numbers: labels,
            whereShown: places,
          })
        : null,
    [deliveries.data, rows, companies.data, labels, places],
  );
  const error =
    deliveries.error ?? apiRows.error ?? companies.error ?? numbers.error ?? shown.error;
  return { routing, error: error ? errorMessage(error) : null };
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  const message = (error as { message?: unknown } | null)?.message;
  return typeof message === "string" ? message : String(error);
}
