import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/binance/order/route";

describe("POST /api/binance/order", () => {
  const origKey = process.env.BINANCE_API_KEY;
  const origSecret = process.env.BINANCE_API_SECRET;

  afterEach(() => {
    vi.unstubAllGlobals();
    if (origKey === undefined) delete process.env.BINANCE_API_KEY;
    else process.env.BINANCE_API_KEY = origKey;
    if (origSecret === undefined) delete process.env.BINANCE_API_SECRET;
    else process.env.BINANCE_API_SECRET = origSecret;
  });

  it("returns 400 when Binance API credentials are missing", async () => {
    delete process.env.BINANCE_API_KEY;
    delete process.env.BINANCE_API_SECRET;

    const req = new NextRequest("http://localhost/api/binance/order", {
      method: "POST",
      body: JSON.stringify({
        mode: "preview",
        symbol: "BTC",
        side: "BUY",
        type: "MARKET",
        quantity: 0.001,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("not configured");
  });

  it("rejects live submit without explicit confirmed: true", async () => {
    process.env.BINANCE_API_KEY = "test_key";
    process.env.BINANCE_API_SECRET = "test_secret";

    const req = new NextRequest("http://localhost/api/binance/order", {
      method: "POST",
      body: JSON.stringify({
        mode: "submit",
        marketType: "FUTURES",
        symbol: "BTC",
        side: "BUY",
        type: "MARKET",
        quantity: 0.001,
        confirmed: false,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Explicit user confirmation");
  });

  it("returns a clear gateway error and does not submit when leverage times out", async () => {
    process.env.BINANCE_API_KEY = "test_key";
    process.env.BINANCE_API_SECRET = "test_secret";

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/positionSide/dual")) {
        return Response.json({ dualSidePosition: false });
      }
      if (url.includes("/exchangeInfo")) {
        return Response.json({
          symbols: [
            {
              symbol: "BTCUSDT",
              filters: [
                { filterType: "PRICE_FILTER", tickSize: "0.1" },
                { filterType: "LOT_SIZE", stepSize: "0.001" },
              ],
            },
          ],
        });
      }
      if (url.endsWith("/leverage")) {
        throw new DOMException("The operation was aborted", "AbortError");
      }
      throw new Error(`Unexpected request: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    const req = new NextRequest("http://localhost/api/binance/order", {
      method: "POST",
      body: JSON.stringify({
        mode: "submit",
        marketType: "FUTURES",
        symbol: "BTC",
        side: "BUY",
        type: "MARKET",
        quantity: 0.001,
        leverage: 5,
        confirmed: true,
      }),
    });

    const res = await POST(req);
    const json = await res.json();

    expect(res.status).toBe(502);
    expect(json.error).toContain("Could not set Binance Futures leverage 5x");
    expect(json.error).toContain("No order was submitted");
    expect(fetchMock).not.toHaveBeenCalledWith(
      expect.stringContaining("/fapi/v1/order"),
      expect.anything()
    );
  });
});
