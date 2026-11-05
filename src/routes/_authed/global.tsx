// Global (#56), in the agency view: the settings that apply to every Client, which each Client's
// config page shows too. The Global recipients, who get every Client's Messages, are added and
// changed here (#115), and each change is in Global's History. Nothing is sent by them yet (#10).
// The spam check is only shown: there is none yet.
import { createFileRoute } from "@tanstack/react-router";
import { useId, type ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { ConfigHistory } from "@/components/config-history";
import { GlobalRecipients } from "@/components/global-recipients";
import { GlobalSettingsList } from "@/components/global-settings";
import { LoadError } from "@/components/message-list";
import { errorMessage, useGlobalSettings, useRecipients } from "@/hooks/use-routing";
import { globalSettings } from "@/lib/contacts";
import { globalRecipients } from "@/lib/recipients";

export const Route = createFileRoute("/_authed/global")({
  head: () => ({ meta: [{ title: "Global · Leads Dashboard" }] }),
  component: GlobalPage,
});

function GlobalPage() {
  const { session } = Route.useRouteContext();
  const global = useGlobalSettings();
  const recipients = useRecipients();
  const settings = global.data === undefined ? null : globalSettings(global.data);
  const error = global.error ?? recipients.error;

  let body: ReactNode;
  if (error) body = <LoadError message={errorMessage(error)} />;
  else if (!settings || !recipients.data) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else
    body = (
      <div className="mx-auto max-w-2xl space-y-6">
        <Section
          label="Global settings"
          hint="Who gets every Client's Messages, and the spam check."
        >
          <GlobalSettingsList
            settings={settings}
            recipients={<GlobalRecipients recipients={globalRecipients(recipients.data)} />}
          />
        </Section>
        <Section label="History" hint="Every change to the Global settings, newest first.">
          <ConfigHistory clientId={null} />
        </Section>
      </div>
    );

  return (
    <AppShell
      session={session}
      view={{ kind: "agency", page: "global" }}
      title="Global"
      subtitle="What applies to every Client. Each Client's config page shows it too."
    >
      {body}
    </AppShell>
  );
}

function Section({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section aria-labelledby={heading} className="rounded-xl border border-zinc-200 bg-white p-5">
      <h2 id={heading} className="text-sm font-medium">
        {label}
      </h2>
      <p className="mt-0.5 text-sm text-zinc-500">{hint}</p>
      <div className="mt-3">{children}</div>
    </section>
  );
}
