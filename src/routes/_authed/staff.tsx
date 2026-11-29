import { createFileRoute } from "@tanstack/react-router";
import { StaffPage } from "@/components/pages/staff";

export const Route = createFileRoute("/_authed/staff")({
  head: () => ({ meta: [{ title: "Staff · Leads Dashboard" }] }),
  component: StaffPage,
});
