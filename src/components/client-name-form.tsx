// Renaming a Client, on the Clients list and on its config page (#29), so the app uses Royal
// Bully's name for it rather than CallSling's (#27, story 9).
import { useState, type FormEvent } from "react";
import { FieldProblem } from "@/components/field-problem";
import { useRenameClient } from "@/hooks/use-client-writes";
import { errorMessage } from "@/hooks/use-routing";
import { clientNameProblem, tidyName, type Client } from "@/lib/clients";

export function ClientNameForm({
  client,
  clients,
  onDone,
  onCancel,
}: {
  client: Client;
  clients: Client[];
  // Called once the name is saved or left as it was; the list closes the form then.
  onDone?: () => void;
  // Shown on the list beside Save; the config page keeps the field open.
  onCancel?: () => void;
}) {
  const [name, setName] = useState(client.name);
  const [problem, setProblem] = useState<string | null>(null);
  const rename = useRenameClient();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (tidyName(name) === client.name) return onDone?.();
    const refused = clientNameProblem(name, clients, client.id);
    setProblem(refused);
    if (refused) return;
    try {
      await rename.mutateAsync({ id: client.id, name });
      onDone?.();
    } catch (error) {
      setProblem(errorMessage(error));
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <div className="flex flex-wrap gap-2">
        <input
          aria-label={`Name of ${client.name}`}
          value={name}
          // The list closes the form once the name is saved, so nothing is typed in meanwhile.
          disabled={rename.isPending}
          onChange={(event) => {
            setName(event.target.value);
            setProblem(null);
          }}
          className="min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm outline-none focus:border-zinc-400 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={rename.isPending}
          className="shrink-0 rounded-lg bg-zinc-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-40"
        >
          {rename.isPending ? "Saving…" : "Save"}
        </button>
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            disabled={rename.isPending}
            className="shrink-0 rounded-lg border border-zinc-200 px-3 py-1.5 text-sm font-medium hover:bg-zinc-50 disabled:opacity-40"
          >
            Cancel
          </button>
        )}
      </div>
      {problem && <FieldProblem message={problem} />}
    </form>
  );
}
