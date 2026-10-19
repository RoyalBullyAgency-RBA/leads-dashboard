// PROTOTYPE, throwaway: the floating variant bar. ← and → cycle too, except while typing.
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { VARIANTS, VARIANT_NAMES, currentVariant, switchVariant } from "./variant";

export function PrototypeSwitcher() {
  const [variant, setVariant] = useState(currentVariant);
  useEffect(() => setVariant(currentVariant()), []);
  const index = VARIANTS.indexOf(variant);
  const go = (step: number) =>
    switchVariant(VARIANTS[(index + step + VARIANTS.length) % VARIANTS.length]!);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]")) return;
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (import.meta.env.PROD) return null;
  return (
    <div className="fixed bottom-4 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full bg-fuchsia-700 px-2 py-1.5 text-sm font-medium text-white shadow-lg ring-4 ring-fuchsia-200">
      <button
        type="button"
        onClick={() => go(-1)}
        className="rounded-full p-1 hover:bg-white/20"
        aria-label="Previous variant"
      >
        <ChevronLeft className="size-4" />
      </button>
      <span className="px-2">
        Prototype {variant} · {VARIANT_NAMES[variant]}
      </span>
      <button
        type="button"
        onClick={() => go(1)}
        className="rounded-full p-1 hover:bg-white/20"
        aria-label="Next variant"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}
