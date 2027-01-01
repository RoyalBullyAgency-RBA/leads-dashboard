import { useEffect, useRef, useState } from "react";
import { Calendar, ChevronDown } from "lucide-react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ActionButton, ActionForm } from "./action";
import { rangeSearch } from "@/lib/period";
export function Picker({
  data,
  agency = false,
  leads = false,
}: {
  agency?: boolean;
  leads?: boolean;
  data: { from: string; through: string; calendar: string; title: string };
}) {
  const trigger = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(data.from);
  const [end, setEnd] = useState(data.through);
  const [month, setMonth] = useState(data.calendar);
  const params = useSearch({ strict: false });
  const search = rangeSearch.parse(params);
  const filters = leads
    ? {
        q: params.q,
        category: params.category,
        source: params.source,
        activity: params.activity,
        all: params.all,
      }
    : {};
  const navigate = useNavigate({
    from: agency
      ? "/dashboard"
      : leads
        ? "/clients/$clientId/leads"
        : "/clients/$clientId/overview",
  });
  const common = {
    ...filters,
    compare: search.compare,
    end: search.start ? undefined : search.end,
  };
  useEffect(() => {
    if (!open) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
        trigger.current?.focus();
      }
    }
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [open]);
  return (
    <div className="relative">
      <ActionButton
        ref={trigger}
        className="inline-flex h-9 items-center gap-1.5 rounded-lg border bg-card px-2 text-sm font-normal hover:border-ring sm:gap-2 sm:px-3"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Calendar className="size-4" aria-hidden />
        {data.title}
        <ChevronDown className="size-4" aria-hidden />
      </ActionButton>
      {open && (
        <div
          className={
            "fixed inset-x-3 top-28 z-30 mx-auto grid max-h-[65dvh] w-72 max-w-[calc(100vw-2rem)] gap-3 overflow-auto rounded-xl border bg-popover p-4 text-sm shadow-lg lg:absolute lg:top-full lg:mx-0 " +
            (agency ? "lg:right-auto lg:left-0" : "lg:right-0 lg:left-auto")
          }
        >
          {(
            [
              ["this", "This month"],
              ["last", "Last month"],
              ["all", "All time"],
            ] as const
          ).map(([range, title]) => (
            <Link key={range} to="." preload={false} search={{ ...common, range }}>
              {title}
            </Link>
          ))}
          <ActionForm
            className="grid gap-2 border-y py-3"
            onSubmit={() =>
              navigate({ to: ".", search: { ...filters, start, end, compare: search.compare } })
            }
          >
            Custom date range
            <label>
              From{" "}
              <input
                required
                type="date"
                value={start}
                max={end}
                onChange={(e) => setStart(e.target.value)}
              />
            </label>
            <label>
              To{" "}
              <input
                required
                type="date"
                value={end}
                min={start}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
            <ActionButton className="rounded bg-primary p-2 text-primary-foreground">
              Show this range
            </ActionButton>
          </ActionForm>
          <ActionForm
            className="grid gap-2"
            onSubmit={() =>
              navigate({ to: ".", search: { ...filters, month, compare: search.compare } })
            }
          >
            <label>
              Custom month{" "}
              <input
                required
                type="month"
                value={month}
                onChange={(e) => setMonth(e.target.value)}
              />
            </label>
            <ActionButton className="rounded border p-2">Show month</ActionButton>
          </ActionForm>
          {!leads && (
            <Link to="." search={{ ...search, compare: search.compare === false }}>
              {search.compare === false ? "Enable" : "Disable"} comparison
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
