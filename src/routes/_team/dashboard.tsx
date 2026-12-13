import { createFileRoute } from "@tanstack/react-router";

import { APP_NAME } from "@/lib/app-name";
import { PageHeader } from "@/ui/page";

// The app's first page. What it shows comes with the leads, in a later plan.
export const Route = createFileRoute("/_team/dashboard")({
  head: () => ({ meta: [{ title: `Dashboard · ${APP_NAME}` }] }),
  component: Dashboard,
});

function Dashboard() {
  return <PageHeader title="Dashboard" description="Your leads will show here." />;
}
