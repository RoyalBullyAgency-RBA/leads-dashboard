// Global (#56), in the agency view: the settings that apply to every Client, which each Client's
// config page shows too. Read-only: they are a dated read of our servers (#122) until editing
// exists in the app (#102), and the database refuses the browser's writes.
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { GlobalSettingsList } from "@/components/global-settings";
import { LoadError } from "@/components/message-list";
import { errorMessage, useGlobalSettings } from "@/hooks/use-routing";
import { globalSettings, readFrom } from "@/lib/contacts";

export const Route = createFileRoute("/_authed/global")({
  head: () => ({ meta: [{ title: "Global · Leads Dashboard" }] }),
  component: GlobalPage,
});

function GlobalPage() {
  const { session } = Route.useRouteContext();
  const global = useGlobalSettings();
  const settings = global.data === undefined ? null : globalSettings(global.data);

  let body: ReactNode;
  if (global.error) body = <LoadError message={errorMessage(global.error)} />;
  else if (!settings) body = <p className="text-sm text-zinc-500">Loading…</p>;
  else
    body = (
      <div className="mx-auto max-w-2xl">
        <section
          aria-label="Global settings"
          className="rounded-xl border border-zinc-200 bg-white p-5"
        >
          <p className="text-sm text-zinc-500">{readFrom(settings.asOf)}</p>
          <div className="mt-3">
            <GlobalSettingsList settings={settings} />
          </div>
          <p className="mt-3 text-sm text-zinc-500">
            The forward is changed on each Facade on our server until editing comes to the app.
          </p>
        </section>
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
