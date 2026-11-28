import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { RingToNumber } from "@/components/ring-to";
import type { Contact } from "@/lib/contacts";

const write = vi.hoisted(() => ({ mutateAsync: vi.fn(() => Promise.resolve()) }));
vi.mock("@/hooks/use-client-writes", () => ({
  useSetRingTo: () => ({ mutateAsync: write.mutateAsync, isPending: false }),
}));

function phone(ringTo: string | null): Contact {
  return {
    value: "+15550100911",
    forwardsTo: [],
    unconfirmed: false,
    callsling: {
      trackingNumberId: "911",
      campaign: null,
      company: { id: "100", name: "Flying Cow" },
      listed: true,
      status: "active",
    },
    ringTo: { value: ringTo, check: ringTo === null ? "not set" : "differs" },
  };
}

const input = () => {
  const field = screen.getByLabelText("Ring-to number for +15550100911");
  if (!(field instanceof HTMLInputElement)) throw new Error("The ring-to number isn't an input");
  return field;
};
const open = () => fireEvent.click(screen.getByRole("button", { name: /ring-to number for/ }));
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save" }));

describe("RingToNumber", () => {
  beforeEach(() => write.mutateAsync.mockClear());

  it("opens with the ring-to number a refresh brought, and saving it unedited writes nothing", () => {
    const { rerender } = render(<RingToNumber phone={phone("2145550100")} />);
    rerender(<RingToNumber phone={phone("2145550199")} />);
    expect(screen.getByText("2145550199")).toBeInTheDocument();

    open();
    expect(input().value).toBe("2145550199");
    save();
    expect(write.mutateAsync).not.toHaveBeenCalled();
  });

  it("opens empty to set a number a refresh found cleared", () => {
    const { rerender } = render(<RingToNumber phone={phone("2145550100")} />);
    rerender(<RingToNumber phone={phone(null)} />);

    open();
    expect(input().value).toBe("");
  });

  it("opens with the saved number again after an edit was cancelled and a refresh changed it", () => {
    const { rerender } = render(<RingToNumber phone={phone("2145550100")} />);
    open();
    fireEvent.change(input(), { target: { value: "2145550142" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    rerender(<RingToNumber phone={phone("2145550199")} />);

    open();
    expect(input().value).toBe("2145550199");
  });

  it("writes nothing when saved unedited after a refresh changed the number while it was open", () => {
    const { rerender } = render(<RingToNumber phone={phone("2145550100")} />);
    open();
    rerender(<RingToNumber phone={phone("2145550199")} />);
    save();
    expect(write.mutateAsync).not.toHaveBeenCalled();
    expect(screen.getByText("2145550199")).toBeInTheDocument();
  });

  it("saves what was typed", () => {
    render(<RingToNumber phone={phone("2145550100")} />);
    open();
    fireEvent.change(input(), { target: { value: "(214) 555-0142" } });
    save();
    expect(write.mutateAsync).toHaveBeenCalledWith({
      trackingNumberId: "911",
      ringTo: "(214) 555-0142",
    });
  });
});
