import { createFileRoute, Outlet } from "@tanstack/react-router";

import { PageHeader, SectionLayout, type SectionItem } from "@/ui/page";

// The agency's Settings: one section at a time, with the list of them beside it.
export const Route = createFileRoute("/_team/settings")({
  component: Settings,
});

function Settings() {
  const items: SectionItem[] = [{ label: "Account", to: "/settings/account" }];
  return (
    <>
      <PageHeader title="Settings" description="Your account." />
      <SectionLayout items={items}>
        <Outlet />
      </SectionLayout>
    </>
  );
}
