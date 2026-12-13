import { createFileRoute } from "@tanstack/react-router";

// The home route ships no og:image, so serve-time hosting can inject the
// project's social preview (explicit og:image or latest screenshot).
export const Route = createFileRoute("/")({
  component: Index,
});

// A still placeholder until the first feature replaces it. The starter's own was an image from
// Lovable's CDN that pulses forever, which no screenshot can hold still and no journey should fetch.
function Index() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-background">
      <h1 className="text-2xl font-semibold text-foreground">Leads Dashboard</h1>
    </main>
  );
}
