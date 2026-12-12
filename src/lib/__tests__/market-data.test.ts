import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchMarketData } from "@/lib/market-data";

describe("market data provider fallback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("uses Binance Futures when a symbol is unavailable on Spot", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith("https://api.binance.com/")) {
        return Response.json(
          { code: -1121, msg: "Invalid symbol." },
          { status: 400 }
        );
      }
      if (url.includes("/fapi/v1/ticker/24hr")) {
        return Response.json({
          lastPrice: "1.25",
          priceChange: "0.10",
          priceChangePercent: "8.7",
          highPrice: "1.30",
          lowPrice: "1.10",
          volume: "1000",
          quoteVolume: "1250",
        });
      }
      if (url.includes("/fapi/v1/klines")) {
        return Response.json([
          [1_700_000_000_000, "1.10", "1.30", "1.00", "1.25", "1000"],
        ]);
      }
      throw new Error(`Unexpected market data request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await fetchMarketData("RIVER", "auto", "1h");

    expect(result.sourceUsed).toBe("binance");
    expect(result.fallbackUsed).toBe(true);
    expect(result.fallbackReason).toContain("used Binance Futures");
    expect(result.ticker.pair).toBe("RIVERUSDT");
    expect(result.ticker.price).toBe(1.25);
    expect(result.candles).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining("coingecko.com"),
      expect.anything()
    );
  });
});
