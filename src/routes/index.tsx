import { createFileRoute, redirect } from "@tanstack/react-router";
import { EntryPage } from "@/components/pages/sign-in";
import { currentSession } from "@/lib/auth";

export const Route = createFileRoute("/")({
  ssr: false,
  beforeLoad: async () => {
    if (await currentSession()) redirect({ to: "/clients", throw: true });
  },
  head: () => ({ meta: [{ title: "Sign in · Leads Dashboard" }] }),
  component: EntryPage,
});
