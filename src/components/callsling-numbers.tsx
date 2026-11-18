// The CallSling page's numbers section (#32): every tracking number seen in a delivery, grouped by
// company, with its Source label typed in here while CallSling's API is closed to us (#24). A
// number is listed from the deliveries themselves, so it shows here even before the database has
// its row.
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { LoadError } from "@/components/message-list";
import { errorMessage, queryKeys, useRouting } from "@/hooks/use-routing";
import { setSourceLabel, tidyName } from "@/lib/clients";
import type { SeenNumber } from "@/lib/routing";
import { cn } from "@/lib/utils";

export function CallSlingNumbers() {
  const { routing, error } = useRouting();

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
              <NumberRow key={number.trackingNumberId} number={number} />
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function NumberRow({ number }: { number: SeenNumber }) {
  const queryClient = useQueryClient();
  const saved = number.source ?? "";
  const [draft, setDraft] = useState(saved);
  // A label saved elsewhere replaces the field's text, unless it is being edited here.
  const [base, setBase] = useState(saved);
  if (saved !== base) {
    setBase(saved);
    if (draft === base) setDraft(saved);
  }
  // Pending until the labels have reloaded, so the field doesn't flick back to the old one.
  const save = useMutation({
    mutationFn: (source: string) =>
      setSourceLabel({
        trackingNumberId: number.trackingNumberId,
        phoneNumber: number.phoneNumber,
        source,
      }),
    onSuccess: (_, source) => setDraft(tidyName(source)),
    // Saving a label can add a number's row, which gives it a ring-to (#113), so those reload too.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.callslingNumbers }),
        queryClient.invalidateQueries({ queryKey: queryKeys.ringTos }),
      ]),
  });
  const changed = tidyName(draft) !== saved;

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-36 flex-1">
        <p className="font-medium tabular-nums">{number.phoneNumber}</p>
        <p className="text-xs text-zinc-500">
          {number.callCount} {number.callCount === 1 ? "call" : "calls"}
        </p>
      </div>
      <form
        className="flex w-full items-center gap-2 sm:w-auto"
        onSubmit={(event) => {
          event.preventDefault();
          if (changed) save.mutate(draft);
        }}
      >
        <input
          aria-label={`Source for ${number.phoneNumber}`}
          value={draft}
          placeholder="No Source yet"
          disabled={save.isPending}
          onChange={(event) => setDraft(event.target.value)}
          className={cn(
            "min-w-0 flex-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-sm disabled:opacity-60 sm:w-56 sm:flex-none",
            !draft && "placeholder:text-amber-800/70",
          )}
        />
        <button
          type="submit"
          disabled={!changed || save.isPending}
          className="shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-30"
        >
          Save
        </button>
      </form>
      {(save.isPending || save.isError || (save.isSuccess && !changed)) && (
        <p className={cn("w-full text-xs", save.isError ? "text-red-700" : "text-zinc-500")}>
          {save.isPending
            ? "Saving…"
            : save.isError
              ? `Couldn't save. ${errorMessage(save.error)}`
              : "Saved"}
        </p>
      )}
    </li>
  );
}
