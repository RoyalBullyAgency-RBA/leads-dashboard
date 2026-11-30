import { useState, type SubmitEvent } from "react";
import { FieldProblem } from "@/components/field-problem";
import { useSetRingTo } from "@/hooks/use-client-writes";
import { errorMessage } from "@/hooks/use-routing";
import { ringToProblem, type RingTo } from "@/lib/contacts";
import { cn } from "@/lib/utils";

const INPUT =
  "min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60";
const PRIMARY =
  "shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40";
const SECONDARY =
  "shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40";

// A CallSling number's: only those have a ring-to.
export function RingToNumber({
  phone,
  trackingNumberId,
  ringTo,
}: {
  phone: string;
  trackingNumberId: string;
  ringTo: RingTo;
}) {
  const rings = (ringTo.value ?? "") !== "";
  const [editing, setEditing] = useState(false);
  // Taken when the editor opens: a refresh may bring another session's change.
  const [opened, setOpened] = useState("");
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const set = useSetRingTo();

  async function save(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // Unedited, so a newer number isn't overwritten with the older one.
    if (value.trim() === opened.trim() || value.trim() === (ringTo.value ?? "")) {
      setEditing(false);
      return;
    }
    const refused = ringToProblem(value);
    setProblem(refused);
    if (refused !== null && refused !== "") return;
    try {
      await set.mutateAsync({ trackingNumberId: trackingNumberId, ringTo: value });
      setEditing(false);
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  if (editing)
    return (
      <div className="w-full">
        <form onSubmit={(event) => void save(event)} className="flex flex-wrap gap-2">
          <input
            aria-label={`Ring-to number for ${phone}`}
            inputMode="tel"
            placeholder="(214) 555-0100"
            value={value}
            disabled={set.isPending}
            onChange={(event) => {
              setValue(event.target.value);
              setProblem(null);
            }}
            className={INPUT}
          />
          <button type="submit" disabled={set.isPending} className={PRIMARY}>
            {set.isPending ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            disabled={set.isPending}
            onClick={() => {
              setEditing(false);
              setProblem(null);
            }}
            className={SECONDARY}
          >
            Cancel
          </button>
        </form>
        <p className="mt-1 text-xs text-zinc-500">
          The number CallSling rings for {phone}. Save it empty to clear it.
        </p>
        {problem !== null && problem !== "" && <FieldProblem message={problem} />}
      </div>
    );
  return (
    <div className="flex w-full flex-wrap items-center gap-2 pl-0.5 text-xs text-zinc-600">
      <span>
        Rings:{" "}
        {rings ? (
          <span className="font-mono text-zinc-800">{ringTo.value}</span>
        ) : (
          <span className="italic">not set</span>
        )}
      </span>
      {rings && <RingToCheck check={ringTo.check} />}
      <button
        type="button"
        aria-label={`${rings ? "Change" : "Set"} the ring-to number for ${phone}`}
        onClick={() => {
          setOpened(ringTo.value ?? "");
          setValue(ringTo.value ?? "");
          setProblem(null);
          setEditing(true);
        }}
        className="font-medium text-zinc-700 underline-offset-2 hover:underline"
      >
        {rings ? "Change" : "Set"}
      </button>
    </div>
  );
}

function RingToCheck({ check }: { check: RingTo["check"] }) {
  return (
    <span
      className={cn(
        "rounded px-1.5 py-0.5",
        check === "matches"
          ? "bg-emerald-50 text-emerald-900 ring-1 ring-emerald-100"
          : "bg-amber-50 text-amber-900 ring-1 ring-amber-200",
      )}
    >
      {check === "matches" ? "matches Own phone" : "differs from Own phone"}
    </span>
  );
}
