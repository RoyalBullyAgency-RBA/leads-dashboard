// Global (#56), in the agency view: the settings that apply to every Client, which each Client's
// config page shows too. Read-only: they are a dated copy of the Client Contacts page, which stays
// the record until editing exists in the app (#52), and the database refuses the browser's writes.
import { createFileRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import { GlobalSettingsList } from "@/components/global-settings";
import { LoadError } from "@/components/message-list";
import { errorMessage, useGlobalSettings } from "@/hooks/use-routing";
import { CHANGE_AT, globalSettings } from "@/lib/contacts";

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
          <p className="text-sm text-zinc-500">
            {settings.asOf
              ? `Copied from Client Contacts v${settings.asOf.version}, as of ${settings.asOf.label}.`
              : "Nothing copied from Client Contacts yet."}
          </p>
          <div className="mt-3">
            <GlobalSettingsList settings={settings} />
          </div>
          <p className="mt-3 text-sm text-zinc-500">
            Client Contacts is the record until editing comes to the app. Change a setting on{" "}
            <a
              href={CHANGE_AT["Client Contacts"]}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-zinc-700 underline underline-offset-2"
            >
              the Client Contacts page
            </a>
            .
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
