import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({
  resolveEffectiveCredentials: vi.fn(async () => ({
    binanceApiKey: "test_key",
    binanceApiSecret: "test_secret",
  })),
}));

import { GET } from "@/app/api/binance/orders/route";

describe("GET /api/binance/orders", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reports both critical Futures endpoint failures with timeout details", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/openOrders?") || url.includes("/positionRisk?")) {
        const timeout = new Error("The operation was aborted");
        timeout.name = "AbortError";
        throw timeout;
      }
      if (url.includes("/openAlgoOrders?") || url.includes("/userTrades?")) {
        return Response.json([]);
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest(
      "http://localhost/api/binance/orders?marketType=FUTURES&symbol=BTC"
    );
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(502);
    expect(json.error).toContain("openOrders:");
    expect(json.error).toContain("positionRisk:");
    expect(json.details.openOrders.error).toContain("Request timed out");
    expect(json.details.positionRisk.error).toContain("Request timed out");
  });

  it("returns available data with a warning when only positions fail", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/positionRisk?")) {
        const timeout = new Error("The operation was aborted");
        timeout.name = "AbortError";
        throw timeout;
      }
      if (url.includes("/openOrders?")) {
        return Response.json([
          {
            orderId: 123,
            symbol: "BTCUSDT",
            side: "BUY",
            type: "LIMIT",
            price: "60000",
            origQty: "0.01",
            executedQty: "0",
            status: "NEW",
            time: 1,
          },
        ]);
      }
      if (url.includes("/openAlgoOrders?") || url.includes("/userTrades?")) {
        return Response.json([]);
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest(
      "http://localhost/api/binance/orders?marketType=FUTURES&symbol=BTC"
    );
    const res = await GET(req);
    const json = await res.json();

    expect(res.status).toBe(200);
    expect(json.openOrders).toHaveLength(1);
    expect(json.warnings).toEqual([
      expect.stringContaining("positionRisk: Request timed out"),
    ]);
  });
});
