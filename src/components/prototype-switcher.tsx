// PROTOTYPE ONLY: floating bar to flip between UI variants via ?variant=. Hidden in production.
import { useNavigate } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect } from "react";

export function PrototypeSwitcher({
  variants,
  current,
}: {
  variants: { key: string; name: string }[];
  current: string;
}) {
  const navigate = useNavigate();
  const i = Math.max(
    0,
    variants.findIndex((v) => v.key === current),
  );
  const go = (step: number) => {
    const next = variants[(i + step + variants.length) % variants.length]!;
    navigate({
      to: ".",
      search: (s: Record<string, unknown>) => ({ ...s, variant: next.key }),
      replace: true,
    });
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.closest("input, textarea, select, [contenteditable]") || t.isContentEditable))
        return;
      if (e.key === "ArrowLeft") go(-1);
      if (e.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (import.meta.env.PROD) return null;
  const v = variants[i]!;
  return (
    <div className="fixed bottom-4 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-1 rounded-full bg-fuchsia-600 px-1.5 py-1.5 text-sm font-medium text-white shadow-2xl ring-2 ring-white/70">
      <button
        onClick={() => go(-1)}
        className="rounded-full p-1.5 hover:bg-white/20"
        aria-label="Previous variant"
      >
        <ChevronLeft className="size-4" />
      </button>
      <span className="min-w-52 px-2 text-center">
        Prototype {v.key} · {v.name}
      </span>
      <button
        onClick={() => go(1)}
        className="rounded-full p-1.5 hover:bg-white/20"
        aria-label="Next variant"
      >
        <ChevronRight className="size-4" />
      </button>
    </div>
  );
}
