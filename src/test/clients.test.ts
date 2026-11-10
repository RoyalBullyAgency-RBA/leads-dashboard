import { describe, expect, it } from "vitest";
import { connectedClientIds, switcherClients } from "@/lib/clients";

const client = (id: string, name: string, active?: boolean) => ({ id, name, active });
const link = (clientId: string | null) => ({ client_id: clientId });

describe("switcherClients (#174)", () => {
  it("lists only Clients with a connection, alphabetically", () => {
    const listed = switcherClients(
      [client("w", "WB Roofing"), client("a", "Art's Gutters"), client("f", "Flying Cow")],
      [link("w"), link("a"), link(null), link("a")],
    );

    expect(listed.active.map((c) => c.name)).toEqual(["Art's Gutters", "WB Roofing"]);
    expect(listed.inactive).toEqual([]);
  });

  it("groups inactive Clients apart, once the flag exists, and counts a Client with none as active", () => {
    const listed = switcherClients(
      [
        client("w", "WB Roofing", false),
        client("a", "Art's Gutters", true),
        client("f", "Flying Cow"),
      ],
      [link("w"), link("a"), link("f")],
    );

    expect(listed.active.map((c) => c.id)).toEqual(["a", "f"]);
    expect(listed.inactive.map((c) => c.id)).toEqual(["w"]);
  });

  it("reads a connection as any linked CallSling company", () => {
    expect([...connectedClientIds([link("a"), link(null), link("b")])]).toEqual(["a", "b"]);
  });
});
