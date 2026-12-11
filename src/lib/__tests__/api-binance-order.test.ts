import { afterEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/binance/order/route";

describe("POST /api/binance/order", () => {
  const origKey = process.env.BINANCE_API_KEY;
  const origSecret = process.env.BINANCE_API_SECRET;

  afterEach(() => {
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
});
