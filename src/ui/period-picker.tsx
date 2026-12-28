import { useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { ActionButton, ActionForm } from "./action";
import { rangeSearch } from "@/lib/period";
export function Picker({
  data,
  agency = false,
}: {
  agency?: boolean;
  data: { from: string; through: string; calendar: string; title: string };
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(data.from);
  const [end, setEnd] = useState(data.through);
  const [month, setMonth] = useState(data.calendar);
  const search = rangeSearch.parse(useSearch({ strict: false }));
  const navigate = useNavigate({ from: agency ? "/dashboard" : "/clients/$clientId/overview" });
  const common = { compare: search.compare, end: search.start ? undefined : search.end };
  return (
    <div className="relative">
      <ActionButton
        className="rounded-lg border px-4 py-2"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {data.title}
      </ActionButton>
      {open && (
        <div
          className="absolute z-10 grid w-72 gap-3 rounded-xl border bg-popover p-4 text-sm shadow-lg"
          style={agency ? { left: 0 } : { right: 0 }}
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
            onSubmit={() => navigate({ to: ".", search: { start, end, compare: search.compare } })}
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
            onSubmit={() => navigate({ to: ".", search: { month, compare: search.compare } })}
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
          <Link to="." search={{ ...search, compare: search.compare === false }}>
            {search.compare === false ? "Enable" : "Disable"} comparison
          </Link>
        </div>
      )}
    </div>
  );
}
