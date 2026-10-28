// The Global settings as a list (#56): the Global page shows them, and each Client's config page
// shows the same list as what the Client gets from Global. Read-only, like the contacts.
import { useId, type ReactNode } from "react";
import type { GlobalSettings } from "@/lib/contacts";

// How the spam check reads, for each state it can be in. There is only "not yet" so far.
const SPAM_CHECK: Record<GlobalSettings["spamCheck"], { shown: string; note: string }> = {
  "not yet": { shown: "Not yet", note: "No Message is filtered today." },
};

export function GlobalSettingsList({ settings }: { settings: GlobalSettings }) {
  return (
    <div className="divide-y divide-zinc-100 rounded-lg border border-zinc-200">
      <Setting
        label="Forward every lead"
        origin={settings.origin}
        note="Set on each Facade on our server today, so the app shows it but doesn't send it."
      >
        {settings.forwardTo.length === 0 ? (
          <p className="text-sm italic text-zinc-500">None yet</p>
        ) : (
          <ul className="min-w-0 space-y-1.5">
            {settings.forwardTo.map((address) => (
              <li key={address} className="font-mono text-sm wrap-break-word">
                {address}
              </li>
            ))}
          </ul>
        )}
      </Setting>
      <Setting label="Spam check" note={SPAM_CHECK[settings.spamCheck].note}>
        <p className="text-sm">{SPAM_CHECK[settings.spamCheck].shown}</p>
      </Setting>
    </div>
  );
}

function Setting({
  label,
  origin,
  note,
  children,
}: {
  label: string;
  origin?: string | null;
  note: string;
  children: ReactNode;
}) {
  const heading = useId();
  return (
    <div
      role="group"
      aria-labelledby={heading}
      className="grid gap-x-4 gap-y-1.5 px-4 py-3 sm:grid-cols-[10rem_minmax(0,1fr)_auto]"
    >
      <h3 id={heading} className="text-sm font-medium">
        {label}
      </h3>
      <div className="min-w-0">
        {children}
        <p className="mt-0.5 text-xs text-zinc-500">{note}</p>
      </div>
      {origin && (
        <span className="w-fit self-start rounded bg-zinc-100 px-1.5 py-0.5 text-xs text-zinc-600">
          {origin}
        </span>
      )}
    </div>
  );
}
