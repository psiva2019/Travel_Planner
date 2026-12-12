import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { BottomNav } from "@/components/BottomNav";

describe("BottomNav", () => {
  it("renders all 6 mobile navigation tabs and marks the active tab", () => {
    const onSelect = vi.fn();
    render(<BottomNav activeTab="market" onSelect={onSelect} pendingCount={2} />);

    const labels = ["Market", "Predict", "Tech", "Assess", "Orders", "History", "Settings"];
    for (const label of labels) {
      expect(screen.getByRole("button", { name: new RegExp(`^${label}`, "i") })).toBeInTheDocument();
    }

    const marketBtn = screen.getByRole("button", { name: /market/i });
    expect(marketBtn).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("button", { name: /assess/i }));
    expect(onSelect).toHaveBeenCalledWith("assess");
  });
});
