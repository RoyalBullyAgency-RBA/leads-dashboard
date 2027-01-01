const colors: Record<string, string> = {
  Inquiry: "bg-emerald-500/10 text-emerald-400",
  Unclear: "bg-amber-500/10 text-amber-400",
  Spam: "bg-rose-500/10 text-rose-400",
};
export function Verdict({ value }: { value: string }) {
  return (
    <span
      className={
        "inline-block shrink-0 rounded-md px-1.5 align-[1px] text-[11px] leading-4 font-medium " +
        (colors[value] ?? "text-muted-foreground")
      }
    >
      {value}
    </span>
  );
}
