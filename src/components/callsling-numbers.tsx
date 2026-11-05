// The CallSling page's numbers section (#32): every tracking number seen in a delivery, grouped by
// company, with its Source. Its Source is where it is shown, set on its Client's config page since
// #112, so this page shows it and no longer edits it. A number is listed from the deliveries
// themselves, so it shows here even before the database has its row.
import { Link } from "@tanstack/react-router";
import { LoadError } from "@/components/message-list";
import { useCallSlingCompanies, useRouting } from "@/hooks/use-routing";
import type { SeenNumber } from "@/lib/routing";

export function CallSlingNumbers() {
  const { routing, error } = useRouting();
  const companies = useCallSlingCompanies();
  const clientOf = new Map(companies.data?.map((c) => [c.company_id, c.client_id]));

  if (!routing) {
    return error ? (
      <LoadError message={error} />
    ) : (
      <p className="text-sm text-zinc-400">Loading…</p>
    );
  }
  if (routing.numbers.length === 0) {
    return (
      <p className="rounded-lg bg-zinc-50 px-4 py-6 text-center text-sm text-zinc-500">
        No numbers yet. Each tracking number appears here once a call to it comes in.
      </p>
    );
  }

  // Already sorted by company, so each company's numbers are together.
  const groups = new Map<string, SeenNumber[]>();
  for (const number of routing.numbers) {
    const key = number.companyId;
    groups.set(key, [...(groups.get(key) ?? []), number]);
  }

  return (
    <div className="space-y-4">
      {error && <LoadError message={error} stale />}
      {[...groups.entries()].map(([key, numbers]) => (
        <div key={key}>
          <h3 className="text-sm font-medium">
            {numbers[0]!.companyName}
            {numbers[0]!.campaignName && (
              <span className="font-normal text-zinc-500">
                {" "}
                · Campaign {numbers[0]!.campaignName}
              </span>
            )}
          </h3>
          <ul className="mt-2 divide-y divide-zinc-100 rounded-lg border border-zinc-200">
            {numbers.map((number) => (
              <NumberRow
                key={number.trackingNumberId}
                number={number}
                clientId={clientOf.get(number.companyId) ?? null}
              />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

// The number's Source, read-only: where it is shown is set on its Client's config page (#112).
function NumberRow({ number, clientId }: { number: SeenNumber; clientId: string | null }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3">
      <div className="min-w-36 flex-1">
        <p className="font-medium tabular-nums">{number.phoneNumber}</p>
        <p className="text-xs text-zinc-500">
          {number.callCount} {number.callCount === 1 ? "call" : "calls"}
        </p>
      </div>
      <div className="w-full text-sm sm:w-auto sm:text-right">
        <p className={number.source ? "text-zinc-700" : "text-amber-800/80"}>
          {number.source ?? "No Source yet"}
        </p>
        {clientId ? (
          <Link
            to="/clients/$clientId/config"
            params={{ clientId }}
            aria-label={`Set where ${number.phoneNumber} is shown`}
            className="text-xs font-medium text-zinc-600 underline-offset-2 hover:underline"
          >
            Set where it is shown
          </Link>
        ) : (
          <p className="text-xs text-zinc-500">
            Link its company to a Client to set where it is shown.
          </p>
        )}
      </div>
    </li>
  );
}
