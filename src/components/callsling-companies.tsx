// The CallSling page's companies table (#30): each CallSling company, keyed by its company ID (#67),
// its campaign if CallSling names one, and the Client its calls go to, picked here and nowhere else
// (#27). A company seen in a delivery but missing from the table is listed too, as not assigned,
// so a new one is never silently dropped; picking a Client for it adds its row.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { LoadError } from "@/components/message-list";
import {
  errorMessage,
  queryKeys,
  useCallSlingCompanies,
  useClients,
  useRouting,
} from "@/hooks/use-routing";
import {
  addCallSlingCompany,
  linkCallSlingCompany,
  type CallSlingCompany,
  type Client,
} from "@/lib/clients";
import { cn } from "@/lib/utils";

// `known` is false for a company only a delivery has named, which has no row yet.
type CompanyRow = { company: CallSlingCompany; known: boolean; calls?: number };

export function CallSlingCompanies() {
  const clients = useClients();
  const companies = useCallSlingCompanies();
  const { routing, error } = useRouting();
  const loadError = error ?? (clients.error ? errorMessage(clients.error) : null);

  if (!companies.data) {
    return companies.error ? (
      <LoadError message={errorMessage(companies.error)} />
    ) : (
      <p className="text-sm text-zinc-400">Loading…</p>
    );
  }

  // New companies first, so they're noticed.
  const rows: CompanyRow[] = [
    ...(routing?.unknownCompanies ?? []).map((unknown): CompanyRow => ({
      company: {
        company_id: unknown.companyId,
        company_name: unknown.companyName,
        campaign_id: unknown.campaignId,
        campaign_name: unknown.campaignName,
        client_id: null,
      },
      known: false,
      calls: unknown.callCount,
    })),
    ...companies.data.map((company): CompanyRow => ({ company, known: true })),
  ];

  return (
    <div className="space-y-3">
      {loadError && <LoadError message={loadError} stale />}
      <div className="overflow-x-auto rounded-lg border border-zinc-200">
        <table aria-label="CallSling companies" className="w-full text-sm">
          <thead className="bg-zinc-50 text-left text-xs text-zinc-500">
            <tr>
              <th className="px-4 py-2.5 font-medium">Company</th>
              <th className="hidden px-4 py-2.5 font-medium sm:table-cell">Campaign</th>
              <th className="px-4 py-2.5 font-medium">Client</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {rows.map((row) => (
              <CompanyRowView key={row.company.company_id} row={row} clients={clients.data} />
            ))}
          </tbody>
        </table>
        {rows.length === 0 && (
          <p className="p-8 text-center text-sm text-zinc-500">No CallSling companies yet.</p>
        )}
      </div>
    </div>
  );
}

function CompanyRowView({ row, clients }: { row: CompanyRow; clients: Client[] | undefined }) {
  const { company, known } = row;
  const queryClient = useQueryClient();
  // Pending until the links have reloaded, so the picker doesn't flick back to the old Client.
  const save = useMutation({
    mutationFn: (clientId: string | null) =>
      known
        ? linkCallSlingCompany(company.company_id, clientId)
        : addCallSlingCompany({ ...company, client_id: clientId }),
    // A link moves its numbers' ring-to numbers to the Client it names (#113), so they reload too.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.callslingCompanies }),
        queryClient.invalidateQueries({ queryKey: queryKeys.ringTos }),
      ]),
  });
  const clientId = save.isPending ? save.variables : company.client_id;

  return (
    <tr className={cn("align-top", !known && "bg-amber-50/50")}>
      <td className="px-4 py-3">
        <p className="font-medium">{company.company_name}</p>
        <p className="text-xs tabular-nums text-zinc-400">Company {company.company_id}</p>
        {/* On a phone the campaign column is hidden, so the campaign sits here. */}
        {company.campaign_id && (
          <p className="text-xs text-zinc-500 sm:hidden">
            Campaign {company.campaign_name} · {company.campaign_id}
          </p>
        )}
        {!known && (
          <p className="mt-1 w-fit rounded-md bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
            New: seen in {row.calls} {row.calls === 1 ? "call" : "calls"}
          </p>
        )}
      </td>
      <td className="hidden px-4 py-3 sm:table-cell">
        {company.campaign_id ? (
          <>
            <p>{company.campaign_name}</p>
            <p className="text-xs tabular-nums text-zinc-400">{company.campaign_id}</p>
          </>
        ) : (
          <p className="text-zinc-400">None in CallSling</p>
        )}
      </td>
      <td className="px-4 py-3">
        <select
          aria-label={`Client for ${company.campaign_name ?? `${company.company_name} (${company.company_id})`}`}
          value={clientId ?? ""}
          disabled={!clients || save.isPending}
          onChange={(event) => save.mutate(event.target.value || null)}
          className={cn(
            "w-full min-w-36 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-sm disabled:opacity-60",
            !clientId && "text-amber-900",
          )}
        >
          <option value="">Not assigned</option>
          {clients?.map((client) => (
            <option key={client.id} value={client.id}>
              {client.name}
            </option>
          ))}
        </select>
        {save.isPending && <p className="mt-1 text-xs text-zinc-500">Saving…</p>}
        {save.isError && (
          <p className="mt-1 text-xs text-red-700">Couldn't save. {errorMessage(save.error)}</p>
        )}
      </td>
    </tr>
  );
}
