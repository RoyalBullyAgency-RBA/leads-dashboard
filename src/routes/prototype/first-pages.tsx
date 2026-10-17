// PROTOTYPE, throwaway: the first pages (entry, sign in, create account, and the first
// CallSling view) on /prototype/first-pages, switchable via ?variant=.
// Round 3 (Stefan, 2026-10-17): round 1's A layout, neutral colours, plain "Leads Dashboard"
// mark. Round 1's B and C are in f35890e; round 2's light entry panel and blue tone in 7a6f5d8.
// Sample data and fake sign-in; nothing is stored. Lives on branch prototype/first-pages only.
// &screen=app opens a variant already signed in.
import { createFileRoute } from "@tanstack/react-router";
import { PrototypeSwitcher } from "@/components/prototype-switcher";
import { VariantA } from "./-first-pages/variant-a";

const VARIANTS = [{ key: "A", name: "Neutral" }];

export const Route = createFileRoute("/prototype/first-pages")({
  validateSearch: (s: Record<string, unknown>): { variant: string; screen?: "app" } => ({
    variant:
      typeof s["variant"] === "string" && VARIANTS.some((v) => v.key === s["variant"])
        ? s["variant"]
        : "A",
    ...(s["screen"] === "app" ? { screen: "app" as const } : {}),
  }),
  head: () => ({
    meta: [{ title: "Prototype · Leads Dashboard" }],
    links: [
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap",
      },
    ],
  }),
  component: FirstPagesPrototype,
});

function FirstPagesPrototype() {
  const { variant, screen } = Route.useSearch();
  const v = VARIANTS.find((x) => x.key === variant) ?? VARIANTS[0]!;
  return (
    <>
      {/* key resets the fake sign-in when switching */}
      <VariantA key={v.key} signedIn={screen === "app"} />
      <PrototypeSwitcher variants={VARIANTS} current={v.key} />
    </>
  );
}
