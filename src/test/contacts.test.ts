import { describe, expect, it } from "vitest";
import { clientContacts, type ContactRow } from "@/lib/contacts";

// Made-up addresses and numbers: real ones live only in the database (#52, story 27).
const FLYING_COW = "client-flying-cow";
const NU_SUNN = "client-nu-sunn";

function row(
  clientId: string,
  kind: ContactRow["kind"],
  value: string,
  more: Partial<ContactRow> = {},
): ContactRow {
  return {
    client_id: clientId,
    kind,
    value,
    forwards_to: [],
    status: "confirmed",
    client_contacts_version: 43,
    client_contacts_date: "2026-10-18",
    ...more,
  };
}

describe("clientContacts", () => {
  it("gives a Client's Facade emails with their forwards, its Own email and Own phone", () => {
    const view = clientContacts({
      clientId: FLYING_COW,
      rows: [
        row(FLYING_COW, "own_phone", "214-555-0100"),
        row(FLYING_COW, "facade_email", "info@cow.example", {
          forwards_to: ["owner@cow.example", "copies@agency.example"],
        }),
        row(FLYING_COW, "own_email", "owner@cow.example"),
        row(NU_SUNN, "own_email", "someone@sun.example"),
      ],
    });

    expect(view.fields).toEqual([
      {
        kind: "facade_email",
        label: "Facade email",
        ownership: "ours",
        origin: "Client Contacts",
        contacts: [
          {
            value: "info@cow.example",
            forwardsTo: ["owner@cow.example", "copies@agency.example"],
            unconfirmed: false,
          },
        ],
      },
      {
        kind: "own_email",
        label: "Own email",
        ownership: "theirs",
        origin: "Client Contacts",
        contacts: [{ value: "owner@cow.example", forwardsTo: [], unconfirmed: false }],
      },
      {
        kind: "own_phone",
        label: "Own phone",
        ownership: "theirs",
        origin: "Client Contacts",
        contacts: [{ value: "214-555-0100", forwardsTo: [], unconfirmed: false }],
      },
    ]);
  });

  it('gives a Client with nothing copied every field with no contacts, for "none yet"', () => {
    const view = clientContacts({
      clientId: FLYING_COW,
      rows: [row(NU_SUNN, "facade_email", "info@sun.example")],
    });

    expect(view.fields.map((f) => [f.label, f.contacts])).toEqual([
      ["Facade email", []],
      ["Own email", []],
      ["Own phone", []],
    ]);
    // The copy still has a date, so the page can say what it was copied from.
    expect(view.asOf).toEqual({ version: 43, date: "2026-10-18", label: "18 Oct" });
  });

  it("is as of the copy's newest version, and leaves out contacts an older version had", () => {
    const view = clientContacts({
      clientId: FLYING_COW,
      rows: [
        row(FLYING_COW, "own_email", "old@cow.example", {
          client_contacts_version: 42,
          client_contacts_date: "2026-10-16",
        }),
        row(FLYING_COW, "own_email", "owner@cow.example", {
          client_contacts_version: 44,
          client_contacts_date: "2026-10-21",
        }),
        row(NU_SUNN, "own_email", "someone@sun.example"),
      ],
    });

    expect(view.asOf).toEqual({ version: 44, date: "2026-10-21", label: "21 Oct" });
    expect(view.fields[1]?.contacts.map((c) => c.value)).toEqual(["owner@cow.example"]);
  });

  it("keeps a value Client Contacts marks unconfirmed unconfirmed, and lists several by value", () => {
    const view = clientContacts({
      clientId: FLYING_COW,
      rows: [
        row(FLYING_COW, "facade_email", "sales@cow.example", { status: "unconfirmed" }),
        row(FLYING_COW, "facade_email", "info@cow.example"),
      ],
    });

    expect(view.fields[0]?.contacts).toEqual([
      { value: "info@cow.example", forwardsTo: [], unconfirmed: false },
      { value: "sales@cow.example", forwardsTo: [], unconfirmed: true },
    ]);
  });

  it("has no as-of date when nothing has been copied for any Client", () => {
    expect(clientContacts({ clientId: FLYING_COW, rows: [] }).asOf).toBeNull();
  });
});
