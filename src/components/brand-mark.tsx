import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

// The plain "Leads Dashboard" mark (Stefan, 2026-10-17, prototype round 3).
export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-8 items-center justify-center rounded-lg bg-zinc-900 text-white",
        className,
      )}
    >
      <Inbox className="size-[55%]" strokeWidth={2} />
    </span>
  );
}
