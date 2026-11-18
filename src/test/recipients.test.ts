import { describe, expect, it } from "vitest";
import { configHistory, type ConfigChangeRow } from "@/lib/contacts";
import {
  channelsText,
  globalRecipients,
  recipientProblem,
  type RecipientInput,
  type RecipientRow,
} from "@/lib/recipients";

// Made-up addresses and numbers: real ones live only in the database (#52, story 27).
function recipient(id: string, more: Partial<RecipientRow> = {}): RecipientRow {
  return {
    id,
    client_id: null,
    name: "Michael",
    how: "email",
    address: "copies@agency.example",
    channels: ["call", "text", "email", "form", "chat"],
    switched_on: true,
    created_at: "2026-11-05T12:00:00Z",
    ...more,
  };
}

describe("globalRecipients", () => {
  it("lists only the recipients with no Client, oldest first, each Channel in the usual order", () => {
    const rows = [
      recipient("sam", {
        name: "Sam",
        created_at: "2026-11-05T13:00:00Z",
        channels: ["chat", "call"],
      }),
      recipient("owner", { client_id: "client-flying-cow", name: "Flying Cow Roofing" }),
      recipient("michael"),
    ];
    expect(globalRecipients(rows).map((r) => [r.id, r.channels])).toEqual([
      ["michael", ["call", "text", "email", "form", "chat"]],
      ["sam", ["call", "chat"]],
    ]);
  });
});

describe("channelsText", () => {
  it("says every Channel for all five, else names them in the usual order", () => {
    expect(channelsText(["chat", "form", "email", "text", "call"])).toBe("every Channel");
    expect(channelsText(["form", "call"])).toBe("call, form");
  });
});

describe("recipientProblem", () => {
  const ok: RecipientInput = {
    name: "Michael",
    how: "email",
    address: "copies@agency.example",
    channels: ["form"],
  };

  it("takes a named recipient with a well-formed address and a Channel", () => {
    expect(recipientProblem(ok)).toBeNull();
    expect(
      recipientProblem({ ...ok, how: "text", address: "(214) 555-0100", channels: ["text"] }),
    ).toBeNull();
  });

  it("refuses a malformed email address", () => {
    expect(recipientProblem({ ...ok, address: "copies.agency.example" })).toBe(
      "That isn't an email address.",
    );
    expect(recipientProblem({ ...ok, address: "copies @agency.example" })).toBe(
      "That isn't an email address.",
    );
    expect(recipientProblem({ ...ok, address: "  " })).toBe("Type an email address.");
  });

  it("refuses a phone number of fewer than 10 digits", () => {
    expect(recipientProblem({ ...ok, how: "text", address: "555-0100" })).toBe(
      "A phone number needs at least 10 digits.",
    );
    expect(recipientProblem({ ...ok, how: "text", address: "" })).toBe("Type a phone number.");
  });

  it("refuses no name and no Channel", () => {
    expect(recipientProblem({ ...ok, name: " " })).toBe("Type a name.");
    expect(recipientProblem({ ...ok, channels: [] })).toBe(
      "Pick at least one Channel, or switch the recipient off.",
    );
  });
});

// Global's History (#115): a Global recipient's changes, logged under no Client.
describe("configHistory for Global", () => {
  function entry(id: number, more: Partial<ConfigChangeRow>): ConfigChangeRow {
    return {
      id,
      client_id: null,
      table_name: "recipients",
      row_id: "michael",
      field: "recipient",
      change: "added",
      before: null,
      after: null,
      changed_by: "stefan@example.com",
      changed_at: `2026-11-05T15:0${id}:00Z`,
      ...more,
    };
  }

  it("says how each Global recipient was added and changed, newest first, and nothing of a Client's", () => {
    const history = configHistory(
      [
        entry(1, {
          after: "Michael · email copies@agency.example · call, text, email, form, chat · on",
          changed_by: null,
        }),
        entry(2, { field: "name", change: "changed", before: "Michael", after: "Mike" }),
        entry(3, {
          field: "how",
          change: "changed",
          before: "Mike (email)",
          after: "Mike (text)",
        }),
        entry(4, {
          field: "address",
          change: "changed",
          before: "Mike (copies@agency.example)",
          after: "Mike ((214) 555-0100)",
        }),
        entry(5, {
          field: "channels",
          change: "changed",
          before: "Mike (call, text, email, form, chat)",
          after: "Mike (text)",
        }),
        entry(6, {
          field: "switched_on",
          change: "changed",
          before: "Mike (on)",
          after: "Mike (off)",
        }),
        entry(7, {
          client_id: "client-flying-cow",
          after: "Owner · email o@cow.example · form · on",
        }),
      ],
      null,
    );
    expect(history.map((e) => [e.who, e.what])).toEqual([
      ["stefan@example.com", "Recipient on or off changed from Mike (on) to Mike (off)"],
      [
        "stefan@example.com",
        "Recipient Channels changed from Mike (call, text, email, form, chat) to Mike (text)",
      ],
      [
        "stefan@example.com",
        "Recipient address changed from Mike (copies@agency.example) to Mike ((214) 555-0100)",
      ],
      ["stefan@example.com", "Recipient reached by changed from Mike (email) to Mike (text)"],
      ["stefan@example.com", "Recipient name changed from Michael to Mike"],
      [
        null,
        "Recipient added: Michael · email copies@agency.example · call, text, email, form, chat · on",
      ],
    ]);
  });

  it("leaves Global's entries out of a Client's History", () => {
    expect(configHistory([entry(1, { after: "Michael · …" })], "client-flying-cow")).toEqual([]);
  });
});
