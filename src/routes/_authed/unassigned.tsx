import { createFileRoute } from "@tanstack/react-router";
import { UnassignedPage } from "@/components/pages/unassigned";

export const Route = createFileRoute("/_authed/unassigned")({
  head: () => ({ meta: [{ title: "Unassigned · Leads Dashboard" }] }),
  component: UnassignedPage,
});
