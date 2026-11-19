// A Client's business details on its config page (#109, spec #102 stories 6–9, 11, 15), and the
// switcher's listing rule (#174).
import { describe, expect, it } from "vitest";
import {
  businessDetails,
  connectedClientIds,
  switcherClients,
  tidyDetail,
  type Client,
} from "@/lib/clients";

function client(more: Partial<Client> = {}): Client {
  return {
    id: "client-flying-cow",
    name: "Flying Cow Roofing",
    flag: null,
    active: true,
    trade: null,
    service_area: null,
    owner_name: null,
    created_at: "2026-10-18T12:00:00Z",
    jobs_crm: null,
    jobs_intake: "unknown",
    jobs_access: "none",
    ...more,
  };
}

describe("businessDetails", () => {
  it("reads None yet for each business detail nobody has typed", () => {
    expect(businessDetails(client())).toEqual([
      { key: "trade", label: "Trade", value: null, shown: "None yet" },
      { key: "service_area", label: "Service area", value: null, shown: "None yet" },
      { key: "owner_name", label: "Owner's name", value: null, shown: "None yet" },
    ]);
  });

  it("shows each detail that has a value, and None yet for the rest", () => {
    const details = businessDetails(client({ trade: "Roofing", owner_name: "Pat Example" }));
    expect(details.map((d) => [d.label, d.shown])).toEqual([
      ["Trade", "Roofing"],
      ["Service area", "None yet"],
      ["Owner's name", "Pat Example"],
    ]);
  });

  it("gives an inactive Client the same details, so its page is as complete", () => {
    const details = businessDetails(client({ active: false, service_area: "Dallas–Fort Worth" }));
    expect(details.map((d) => d.shown)).toEqual(["None yet", "Dallas–Fort Worth", "None yet"]);
  });
});

describe("tidyDetail", () => {
  it("trims a typed detail and closes up runs of spaces", () => {
    expect(tidyDetail("  Dallas   Fort Worth ")).toBe("Dallas Fort Worth");
  });

  it("reads a detail left blank as none, so it shows None yet again", () => {
    expect(tidyDetail("   ")).toBeNull();
    expect(tidyDetail("")).toBeNull();
  });
});

// A Client as listed, by #109's `active` flag.
const listedClient = (id: string, name: string, active = true) => client({ id, name, active });
const link = (clientId: string | null) => ({ client_id: clientId });

describe("switcherClients (#174)", () => {
  it("lists only Clients with a connection, alphabetically", () => {
    const listed = switcherClients(
      [
        listedClient("w", "WB Roofing"),
        listedClient("a", "Art's Gutters"),
        listedClient("f", "Flying Cow"),
      ],
      [link("w"), link("a"), link(null), link("a")],
    );

    expect(listed.active.map((c) => c.name)).toEqual(["Art's Gutters", "WB Roofing"]);
    expect(listed.inactive).toEqual([]);
  });

  // #109's flag: an inactive Client with a connection is still listed, in its own group at the
  // bottom, alphabetically (stories 10–12); one with no connection stays out like any other.
  it("puts connected Clients marked inactive in their own group, alphabetically", () => {
    const listed = switcherClients(
      [
        listedClient("w", "WB Roofing", false),
        listedClient("a", "Art's Gutters"),
        listedClient("d", "Drainiacz", false),
        listedClient("f", "Flying Cow"),
        listedClient("o", "Omerta", false),
      ],
      [link("w"), link("a"), link("d"), link("f")],
    );

    expect(listed.active.map((c) => c.name)).toEqual(["Art's Gutters", "Flying Cow"]);
    expect(listed.inactive.map((c) => c.name)).toEqual(["Drainiacz", "WB Roofing"]);
  });

  it("reads a connection as any linked CallSling company", () => {
    expect([...connectedClientIds([link("a"), link(null), link("b")])]).toEqual(["a", "b"]);
  });
});
