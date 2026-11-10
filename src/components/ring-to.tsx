// Where a Facade phone rings, typed on its Client's config page (#113, spec #102 stories 29-31),
// since CallSling's API can't tell us. Beside it, how it compares with the Client's Own phones:
// it matches one, it is marked when it differs, or it is "not set". Saving it empty clears it. The
// database logs each change in the Client's History, and its 5-minute check puts a ring-to that
// differs on Health.
import { useState, type FormEvent } from "react";
import { FieldProblem } from "@/components/field-problem";
import { useSetRingTo } from "@/hooks/use-client-writes";
import { errorMessage } from "@/hooks/use-routing";
import { ringToProblem, type Contact, type RingTo } from "@/lib/contacts";
import { cn } from "@/lib/utils";

const INPUT =
  "min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60";
const PRIMARY =
  "shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40";
const SECONDARY =
  "shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40";

export function RingToNumber({ clientId, phone }: { clientId: string; phone: Contact }) {
  const ringTo = phone.ringTo!;
  const [editing, setEditing] = useState(false);
  // What the editor opened with, the number saved then, and what is typed. A refresh may bring
  // another session's change while the editor is closed or open, so both are taken when it opens
  // (review of #152, F2).
  const [opened, setOpened] = useState("");
  const [value, setValue] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const set = useSetRingTo();

  async function save(event: FormEvent) {
    event.preventDefault();
    // Nothing typed over what it opened with, or the number saved now: nothing to write, so a
    // refresh that came while it was open isn't overwritten with the older number.
    if (value.trim() === opened.trim() || value.trim() === (ringTo.value ?? ""))
      return setEditing(false);
    const refused = ringToProblem(value);
    setProblem(refused);
    if (refused) return;
    try {
      await set.mutateAsync({
        clientId,
        trackingNumberId: phone.callsling!.trackingNumberId,
        phoneNumber: phone.value,
        ringTo: value,
      });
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
            aria-label={`Ring-to number for ${phone.value}`}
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
          The number CallSling rings for {phone.value}. Save it empty to clear it.
        </p>
        {problem && <FieldProblem message={problem} />}
      </div>
    );
  return (
    <div className="flex w-full flex-wrap items-center gap-2 pl-0.5 text-xs text-zinc-600">
      <span>
        Rings:{" "}
        {ringTo.value ? (
          <span className="font-mono text-zinc-800">{ringTo.value}</span>
        ) : (
          <span className="italic">not set</span>
        )}
      </span>
      {ringTo.value && <RingToCheck check={ringTo.check} />}
      <button
        type="button"
        aria-label={`${ringTo.value ? "Change" : "Set"} the ring-to number for ${phone.value}`}
        onClick={() => {
          setOpened(ringTo.value ?? "");
          setValue(ringTo.value ?? "");
          setProblem(null);
          setEditing(true);
        }}
        className="font-medium text-zinc-700 underline-offset-2 hover:underline"
      >
        {ringTo.value ? "Change" : "Set"}
      </button>
    </div>
  );
}

// A ring-to that differs is marked, so a wrong forward is caught without opening CallSling (#102,
// story 30).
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
