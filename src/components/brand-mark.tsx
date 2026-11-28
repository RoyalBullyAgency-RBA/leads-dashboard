import { Inbox } from "lucide-react";
import { cn } from "@/lib/utils";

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
