import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { companyCatalog, createClient } from "@/functions/create-client";
import { refreshed } from "@/lib/refreshed";
import { ActionForm } from "./action";

export function AddClient() {
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!saving) setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus />
          Add client
        </Button>
      </DialogTrigger>
      {open && <Editor saving={saving} setSaving={setSaving} close={() => setOpen(false)} />}
    </Dialog>
  );
}

type Claim = { company: string; version: number };
const field = "h-9 w-full rounded-lg border bg-transparent px-3 text-sm";
function Editor({
  saving,
  setSaving,
  close,
}: {
  saving: boolean;
  setSaving: (busy: boolean) => void;
  close: () => void;
}) {
  const navigate = useNavigate();
  const cache = useQueryClient();
  const [business, setBusiness] = useState("");
  const [search, setSearch] = useState("");
  const [claims, setClaims] = useState<Claim[]>([]);
  const [error, setError] = useState("");
  const catalog = useQuery({
    queryKey: ["companyCatalog"],
    queryFn: () => companyCatalog(),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const query = search.trim().toLowerCase();
  const digits = query.replace(/\D/g, "");
  const options = catalog.data?.filter(
    (c) =>
      c.name.toLowerCase().includes(query) ||
      (digits &&
        /^[+()\d\s.-]+$/.test(query) &&
        c.numbers.some((n) => n.replace(/\D/g, "").includes(digits))),
  );
  async function save() {
    if (saving || !business.trim()) return;
    setSaving(true);
    setError("");
    try {
      const result = await createClient({ data: { business, claims } });
      if (!result.ok) {
        setError(result.error.message);
        if (result.error.code === "stale") {
          setClaims([]);
          await refreshed(cache, [["companyCatalog"]]);
        }
        return;
      }
      await refreshed(cache, [["workspaceNames"]]);
      await navigate({
        to: "/clients/$clientId/overview",
        params: { clientId: result.value },
        search: { range: "all" },
      });
      close();
    } finally {
      setSaving(false);
    }
  }
  return (
    <DialogContent className="max-h-[95dvh] max-w-xl overflow-auto">
      <DialogTitle>Add client</DialogTitle>
      <ActionForm onSubmit={save}>
        <fieldset disabled={saving} className="min-w-0 space-y-4 text-sm">
          <label className="block font-semibold">
            Business name
            <input
              className={field + " mt-2 block"}
              value={business}
              onChange={(e) => {
                setBusiness(e.target.value);
                setError("");
              }}
            />
          </label>
          <div className="space-y-2">
            <strong>CallSling companies · {claims.length} selected</strong>
            <DialogDescription>
              Optional. Each link adds all past calls and texts to this workspace.
            </DialogDescription>
            <input
              type="search"
              aria-label="Search by company or tracking number"
              placeholder="Search by company or tracking number"
              className={field}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {catalog.isFetching ? (
              <p role="status">Loading companies…</p>
            ) : catalog.isError ? (
              <Button type="button" onClick={() => catalog.refetch()}>
                Retry loading companies
              </Button>
            ) : !options?.length ? (
              <p>No matching companies.</p>
            ) : (
              <div className="max-h-72 divide-y overflow-y-auto rounded-lg border">
                {options.map(({ company, version, name, numbers, calls, texts, owner }) => (
                  <label
                    key={company}
                    className="flex items-start gap-3 p-3 has-enabled:hover:bg-muted"
                  >
                    <input
                      className="mt-1 size-4 shrink-0"
                      type="checkbox"
                      disabled={owner !== null}
                      checked={claims.some((c) => c.company === company)}
                      onChange={(e) => {
                        setError("");
                        setClaims(
                          e.target.checked
                            ? [...claims, { company, version }]
                            : claims.filter((c) => c.company !== company),
                        );
                      }}
                    />
                    <span className="min-w-0 break-words text-xs text-muted-foreground">
                      <strong
                        className={"block text-sm " + (owner === null ? "text-foreground" : "")}
                      >
                        {name}
                      </strong>
                      {numbers.map(
                        (n) => n.replace(/^(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3") + " · ",
                      )}
                      {calls} {calls === 1 ? "call" : "calls"} · {texts}{" "}
                      {texts === 1 ? "text" : "texts"}
                      {owner !== null && (
                        <span className="mt-1 block">Linked to {owner}. Unlink there first.</span>
                      )}
                    </span>
                  </label>
                ))}
              </div>
            )}
          </div>
          {error && <p role="alert">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" disabled={!business.trim() || saving}>
              Create and open workspace
            </Button>
          </div>
          {saving && <p role="status">Creating client…</p>}
        </fieldset>
      </ActionForm>
    </DialogContent>
  );
}
