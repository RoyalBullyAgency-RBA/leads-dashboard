import { createFileRoute } from "@tanstack/react-router";
import { HealthPage } from "@/components/pages/health";

export const Route = createFileRoute("/_authed/health")({
  head: () => ({ meta: [{ title: "Health · Leads Dashboard" }] }),
  component: HealthPage,
});
