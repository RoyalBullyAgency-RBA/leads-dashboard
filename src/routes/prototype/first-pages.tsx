// PROTOTYPE, throwaway: the first pages (entry, sign in, create account, and the first
// CallSling view) on /prototype/first-pages, switchable via ?variant=.
// Round 2 (2026-10-17): Stefan picked A and asked for it neutral, without the yellow and with
// less Royal Bully branding; A is greyscale, A2 adds one quiet blue accent. Round 1's B and C
// are in this branch's history (f35890e).
// Sample data and fake sign-in; nothing is stored. Lives on branch prototype/first-pages only.
// &screen=app opens a variant already signed in.
import { createFileRoute } from "@tanstack/react-router";
import { PrototypeSwitcher } from "@/components/prototype-switcher";
import { VariantA, type Tone } from "./-first-pages/variant-a";

const VARIANTS: { key: string; name: string; tone: Tone }[] = [
  { key: "A", name: "Neutral", tone: "neutral" },
  { key: "A2", name: "Neutral, blue accent", tone: "blue" },
];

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
      <VariantA key={v.key} tone={v.tone} signedIn={screen === "app"} />
      <PrototypeSwitcher variants={VARIANTS} current={v.key} />
    </>
  );
}
