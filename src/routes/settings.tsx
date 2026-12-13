import { createFileRoute } from "@tanstack/react-router";

import { SettingsStub } from "../proto/pages";

export const Route = createFileRoute("/settings")({
  head: () => ({ meta: [{ title: "Settings · Leads Dashboard" }] }),
  component: SettingsStub,
});
