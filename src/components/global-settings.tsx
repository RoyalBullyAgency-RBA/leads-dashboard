// The Global settings as a list (#56): the Global page shows them, and each Client's config page
// shows the same list as what the Client gets from Global. The Global page passes its recipients,
// which it changes (#115); a Client's config page lists them under its own Recipients instead
// (#116). The spam check is only shown.
import { useId, type ReactNode } from "react";
import type { GlobalSettings } from "@/lib/contacts";

// How the spam check reads, for each state it can be in. There is only "not yet" so far.
const SPAM_CHECK: Record<GlobalSettings["spamCheck"], { shown: string; note: string }> = {
  "not yet": { shown: "Not yet", note: "No Message is filtered today." },
};

export function GlobalSettingsList({
  settings,
  recipients,
}: {
  settings: GlobalSettings;
  recipients?: ReactNode;
}) {
  return (
    <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
      {recipients && (
        <Setting
          label="Global recipients"
          note="Nothing is sent by these settings yet: today's forward is still set on each Facade on our server."
        >
          {recipients}
          {/* Michael was seeded from the forward the server read found (#122). */}
          {settings.asOf && (
            <p className="mt-2 text-xs text-zinc-500">
              Michael was first set from the forward our servers had on {settings.asOf.label}.
            </p>
          )}
        </Setting>
      )}
      <Setting label="Spam check" note={SPAM_CHECK[settings.spamCheck].note}>
        <p className="text-sm">{SPAM_CHECK[settings.spamCheck].shown}</p>
      </Setting>
    </div>
  );
}

function Setting({ label, note, children }: { label: string; note: string; children: ReactNode }) {
  const heading = useId();
  return (
    <div
      role="group"
      aria-labelledby={heading}
      className="grid gap-x-4 gap-y-1.5 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)]"
    >
      <h3 id={heading} className="text-sm font-medium">
        {label}
      </h3>
      <div className="min-w-0">
        {children}
        <p className="mt-1 text-xs text-zinc-500">{note}</p>
      </div>
    </div>
  );
}
