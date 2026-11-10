// A Fact's editor and confirmation write to the row the person opened them on (#204 review 2, F4):
// a refetch that brings someone else's change meanwhile must not become the row the write is
// guarded on, or a stale draft overwrites the value nobody here saw.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { ClientFacts } from "@/components/client-facts";
import { clientFacts, type FactRow } from "@/lib/facts";

const writes = vi.hoisted(() => ({
  calls: [] as { name: string; input: Record<string, unknown> }[],
}));

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

vi.mock("@/hooks/use-client-writes", () => {
  const hook = (name: string) => () => ({
    isPending: false,
    mutateAsync: async (input: Record<string, unknown>) => {
      writes.calls.push({ name, input });
    },
  });
  return {
    useSaveFactValue: hook("value"),
    useSaveFactNone: hook("none"),
    useConfirmFact: hook("confirm"),
    useRemoveFact: hook("remove"),
  };
});

const COW = "c0000000-0000-0000-0000-000000000001";

const opened: FactRow = {
  id: "f1",
  client_id: COW,
  key: "ein",
  value: "12-3456789",
  none_reason: null,
  status: "suggested",
  source: "IRS letter",
  proof_url: null,
  confirmed_by: null,
  confirmed_at: null,
  entered_by: "stefan@example.com",
  entered_at: "2026-11-11T15:00:00.123456+00:00",
};

const meanwhile: FactRow = {
  ...opened,
  value: "98-7654321",
  entered_by: "michael@example.com",
  entered_at: "2026-11-11T15:05:00+00:00",
};

const page = (rows: FactRow[]) => <ClientFacts clientId={COW} facts={clientFacts(rows, COW)} />;

beforeEach(() => {
  writes.calls = [];
});

describe("a write begun before someone else's change", () => {
  it("saves a changed value against the row the editor opened on", async () => {
    const view = render(page([opened]));
    fireEvent.click(screen.getByRole("button", { name: "Change EIN" }));
    fireEvent.change(screen.getByLabelText("Source"), { target: { value: "EIN letter" } });

    view.rerender(page([meanwhile]));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(writes.calls).toHaveLength(1));
    expect(writes.calls[0]).toMatchObject({ name: "value", input: { seen: opened } });
  });

  it("saves None against the row the editor opened on", async () => {
    const view = render(page([opened]));
    fireEvent.click(screen.getByRole("button", { name: "Change EIN" }));
    fireEvent.click(screen.getByLabelText("None"));
    fireEvent.change(screen.getByLabelText("Why it's None"), { target: { value: "Sold" } });

    view.rerender(page([meanwhile]));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(writes.calls).toHaveLength(1));
    expect(writes.calls[0]).toMatchObject({ name: "none", input: { seen: opened } });
  });

  it("adds a Fact as new though someone else added it meanwhile", async () => {
    const view = render(page([]));
    fireEvent.click(screen.getByRole("button", { name: "Add EIN" }));
    fireEvent.change(screen.getByRole("textbox", { name: "EIN" }), {
      target: { value: "111111111" },
    });

    view.rerender(page([meanwhile]));
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(writes.calls).toHaveLength(1));
    expect(writes.calls[0]).toMatchObject({ name: "value", input: { seen: null } });
  });

  it("confirms the value the confirmation opened on", async () => {
    const view = render(page([opened]));
    fireEvent.click(screen.getByRole("button", { name: "Mark EIN Confirmed" }));
    fireEvent.change(screen.getByLabelText("Who confirmed the EIN?"), {
      target: { value: "Michael" },
    });

    view.rerender(page([meanwhile]));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));

    await waitFor(() => expect(writes.calls).toHaveLength(1));
    expect(writes.calls[0]).toMatchObject({ name: "confirm", input: { seen: opened } });
  });
});
