import { afterEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { BottomNav } from "@/components/BottomNav";
import { OrdersScreen } from "@/components/OrdersScreen";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("BottomNav", () => {
  it("renders all 6 mobile navigation tabs and marks the active tab", () => {
    const onSelect = vi.fn();
    render(<BottomNav activeTab="market" onSelect={onSelect} pendingCount={2} />);

    const labels = ["Market", "Scan", "Predict", "Tech", "Assess", "Orders", "History", "Settings"];
    for (const label of labels) {
      expect(screen.getByRole("button", { name: new RegExp(`^${label}`, "i") })).toBeInTheDocument();
    }

    const marketBtn = screen.getByRole("button", { name: /market/i });
    expect(marketBtn).toHaveAttribute("aria-current", "page");

    fireEvent.click(screen.getByRole("button", { name: /assess/i }));
    expect(onSelect).toHaveBeenCalledWith("assess");
  });
});

describe("OrdersScreen", () => {
  it("shares an in-flight request across Strict Mode effect replays", async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        marketType: "FUTURES",
        openOrders: [],
        positions: [],
        takenTrades: [],
        summary: {
          totalUnrealizedPnl: 0,
          totalRealizedPnl: 0,
          netPnl: 0,
        },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    render(
      <StrictMode>
        <OrdersScreen enabledSymbols={["BTC", "ETH", "RIVER"]} />
      </StrictMode>
    );

    expect(await screen.findByText("Open Orders (0)")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
