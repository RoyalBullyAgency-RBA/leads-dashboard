import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Royal Bully Leads Dashboard" },
      { name: "description", content: "Royal Bully Leads Dashboard: coming soon" },
      { property: "og:title", content: "Royal Bully Leads Dashboard" },
      { property: "og:description", content: "Royal Bully Leads Dashboard: coming soon" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <p className="text-center text-xl font-semibold text-foreground">
        Royal Bully Leads Dashboard: coming soon
      </p>
    </div>
  );
}
