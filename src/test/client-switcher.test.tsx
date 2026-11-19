// The Client switcher's order (#174 story 4: Agency first, then Clients alphabetically, "so that the
// order never shifts under me"). Review 3 of #181, F3: cmdk's own search ranking reordered the
// options in the page and left them so once the field was cleared. The order is the one
// `switcherClients` gives, in every group, while typing and after.
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ClientSwitcher } from "@/components/client-switcher";

vi.mock("@tanstack/react-router", () => ({ useNavigate: () => vi.fn() }));

vi.mock("@/hooks/use-routing", () => ({
  useClients: () => ({
    data: [
      { id: "1", name: "North Roofing", active: true },
      { id: "2", name: "North Roof", active: false },
      { id: "3", name: "Roof Repair", active: false },
      { id: "4", name: "Ace Roof Co", active: true },
      { id: "5", name: "Roof Pros", active: true },
    ],
  }),
  useCallSlingCompanies: () => ({
    data: ["1", "2", "3", "4", "5"].map((client_id) => ({ client_id })),
  }),
}));

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  HTMLElement.prototype.scrollIntoView = vi.fn();
});

afterEach(() => vi.unstubAllGlobals());

function open() {
  render(<ClientSwitcher clientId={null} />);
  fireEvent.click(screen.getByRole("button", { name: /Switch Client/ }));
  const dialog = within(screen.getByRole("dialog"));
  const input = dialog.getByRole("combobox");
  const names = (group: string) =>
    within(dialog.getByRole("group", { name: group }))
      .queryAllByRole("option")
      .map((o) => o.textContent);
  const type = (value: string) => fireEvent.change(input, { target: { value } });
  return { names, type };
}

describe("ClientSwitcher", () => {
  it("keeps inactive Clients alphabetical after clearing the search", () => {
    const { names, type } = open();
    expect(names("Inactive")).toEqual(["NRNorth Roof", "RRRoof Repair"]);
    // "roof" ranks Roof Repair (a word start) above North Roof.
    type("roof");
    expect(names("Inactive")).toEqual(["NRNorth Roof", "RRRoof Repair"]);
    type("");
    expect(names("Inactive")).toEqual(["NRNorth Roof", "RRRoof Repair"]);
  });

  it("keeps active Clients alphabetical while typing and after clearing", () => {
    const { names, type } = open();
    const all = ["ARAce Roof Co", "NRNorth Roofing", "RPRoof Pros"];
    expect(names("Clients")).toEqual(all);
    type("roof");
    expect(names("Clients")).toEqual(all);
    type("ro");
    expect(names("Clients")).toEqual(all);
    type("");
    expect(names("Clients")).toEqual(all);
  });

  it("narrows to the Clients whose name has what was typed, in any case", () => {
    const { names, type } = open();
    type("ROOF PR");
    expect(names("Clients")).toEqual(["RPRoof Pros"]);
    expect(screen.queryByRole("group", { name: "Inactive" })).toBeNull();
    type("zzz");
    expect(screen.getByText("No Client by that name.")).toBeTruthy();
  });

  it("opens with all choices after switching between Client Leads pages", () => {
    const { rerender } = render(<ClientSwitcher clientId="1" />);
    const show = () => fireEvent.click(screen.getByRole("button", { name: /Switch Client/ }));
    show();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "rep" } });
    fireEvent.click(screen.getByRole("option", { name: /Roof Repair/ }));
    expect(screen.queryByRole("dialog")).toBeNull();

    rerender(<ClientSwitcher clientId="3" />);
    show();
    expect(screen.getByRole("combobox")).toHaveValue("");
    expect(screen.getByRole("option", { name: /Agency/ })).toBeVisible();
  });

  it("opens with all choices after picking Agency from a search", () => {
    const { rerender } = render(<ClientSwitcher clientId="1" />);
    const show = () => fireEvent.click(screen.getByRole("button", { name: /Switch Client/ }));
    show();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "age" } });
    fireEvent.click(screen.getByRole("option", { name: /Agency/ }));
    expect(screen.queryByRole("dialog")).toBeNull();

    rerender(<ClientSwitcher clientId={null} />);
    show();
    expect(screen.getByRole("combobox")).toHaveValue("");
    expect(screen.getByRole("option", { name: /Roof Repair/ })).toBeVisible();
  });
});
