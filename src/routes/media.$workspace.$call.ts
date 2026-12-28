import { createFileRoute } from "@tanstack/react-router";
import { recording } from "@/functions/recording";

export const Route = createFileRoute("/media/$workspace/$call")({
  server: {
    handlers: { GET: ({ request, params }) => recording(request, params.workspace, params.call) },
  },
});
