// Every change to a Client's config, or to Global's for no Client, newest first, with who and when
// (#108, #115). The database writes each entry, so a change made outside the app is here too, with
// no one named. A Client's config page and the Global page each show their own.
import { format } from "date-fns";
import type { ReactNode } from "react";
import { LoadError } from "@/components/message-list";
import { errorMessage, useConfigChanges } from "@/hooks/use-routing";
import { configHistory } from "@/lib/contacts";

export function ConfigHistory({ clientId }: { clientId: string | null }) {
  const changes = useConfigChanges(clientId);

  let shown: ReactNode;
  if (changes.error) shown = <LoadError message={errorMessage(changes.error)} />;
  else if (!changes.data) shown = <p className="text-sm text-zinc-400">Loading…</p>;
  else {
    const entries = configHistory(changes.data, clientId);
    shown =
      entries.length === 0 ? (
        <p className="text-sm italic text-zinc-500">None yet</p>
      ) : (
        <ol className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
          {entries.map((entry) => (
            <li key={entry.id} className="px-4 py-2.5 text-sm">
              <p className="wrap-break-word">{entry.what}</p>
              <p className="mt-0.5 text-xs text-zinc-500">
                {entry.who ?? "Outside the app"} ·{" "}
                <time dateTime={entry.at}>{format(new Date(entry.at), "d MMM yyyy, HH:mm")}</time>
              </p>
            </li>
          ))}
        </ol>
      );
  }
  return shown;
}
