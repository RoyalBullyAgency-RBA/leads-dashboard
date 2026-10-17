// PROTOTYPE, throwaway: three variants of the first pages (entry, sign in, create account, and
// the first CallSling view), switchable via ?variant=A|B|C on /prototype/first-pages.
// Sample data and fake sign-in; nothing is stored. Lives on branch prototype/first-pages only.
// &screen=app opens a variant already signed in.
import { createFileRoute } from "@tanstack/react-router";
import { PrototypeSwitcher } from "@/components/prototype-switcher";
import { VariantA, name as nameA } from "./-first-pages/variant-a";
import { VariantB, name as nameB } from "./-first-pages/variant-b";
import { VariantC, name as nameC } from "./-first-pages/variant-c";

const VARIANTS = [
  { key: "A", name: nameA, Component: VariantA },
  { key: "B", name: nameB, Component: VariantB },
  { key: "C", name: nameC, Component: VariantC },
];

export const Route = createFileRoute("/prototype/first-pages")({
  validateSearch: (s: Record<string, unknown>): { variant: string; screen?: "app" } => ({
    variant:
      typeof s["variant"] === "string" && VARIANTS.some((v) => v.key === s["variant"])
        ? s["variant"]
        : "A",
    ...(s["screen"] === "app" ? { screen: "app" as const } : {}),
  }),
  head: () => ({ meta: [{ title: "Prototype · first pages" }] }),
  component: FirstPagesPrototype,
});

function FirstPagesPrototype() {
  const { variant, screen } = Route.useSearch();
  const v = VARIANTS.find((x) => x.key === variant) ?? VARIANTS[0]!;
  return (
    <>
      {/* key resets each variant's fake sign-in when switching */}
      <v.Component key={v.key} signedIn={screen === "app"} />
      <PrototypeSwitcher variants={VARIANTS} current={v.key} />
    </>
  );
}
