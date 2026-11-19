// The weekly chart on a Client's Leads. Review 2 of #239, F6: a focused bar stays focused in the
// chart's state when the address changes its weeks, so it can't point at a week the new list lacks.
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { WeekBars } from "@/components/client-leads";

const weeksOf = (count: number, label: (i: number) => string) =>
  Array.from({ length: count }, (_, i) => ({ label: label(i), calls: i }));

describe("WeekBars", () => {
  it("shows the last week when the focused one is past a shorter list", () => {
    const long = weeksOf(49, (i) => `Week ${i}, 2025`);
    const { rerender } = render(<WeekBars weeks={long} custom />);
    fireEvent.focus(screen.getByRole("button", { name: "Week of Week 48, 2025: 48 calls" }));

    rerender(<WeekBars weeks={weeksOf(26, (i) => `Week ${i}`)} custom={false} />);

    expect(screen.getByText("calls, week of Week 25")).toBeTruthy();
  });

  it("shows the last week when the focused one isn't in a list as long", () => {
    const { rerender } = render(<WeekBars weeks={weeksOf(26, (i) => `A ${i}`)} custom />);
    fireEvent.focus(screen.getByRole("button", { name: "Week of A 3: 3 calls" }));
    expect(screen.getByText("calls, week of A 3")).toBeTruthy();

    rerender(<WeekBars weeks={weeksOf(26, (i) => `B ${i}`)} custom />);

    expect(screen.getByText("calls, week of B 25")).toBeTruthy();
  });

  it("keeps a focused week that the new list still has", () => {
    const { rerender } = render(<WeekBars weeks={weeksOf(26, (i) => `W ${i}`)} custom />);
    fireEvent.focus(screen.getByRole("button", { name: "Week of W 20: 20 calls" }));

    rerender(
      <WeekBars weeks={weeksOf(26, (i) => `W ${i}`).map((w) => ({ ...w, calls: 1 }))} custom />,
    );

    expect(screen.getByText("calls, week of W 20")).toBeTruthy();
  });
});
