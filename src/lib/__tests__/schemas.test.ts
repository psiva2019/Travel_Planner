import { describe, expect, it } from "vitest";
import {
  AssessmentRequestSchema,
  BinanceOrderRequestSchema,
  UserSettingsSchema,
  getCoinMeta,
} from "@/lib/schemas";

describe("Zod schemas", () => {
  it("validates BinanceOrderRequestSchema rules", () => {
    const validMarket = BinanceOrderRequestSchema.safeParse({
      mode: "preview",
      symbol: "BTC",
      side: "BUY",
      type: "MARKET",
      quantity: 0.01,
    });
    expect(validMarket.success).toBe(true);

    const missingLimitPrice = BinanceOrderRequestSchema.safeParse({
      mode: "preview",
      symbol: "ETH",
      side: "SELL",
      type: "LIMIT",
      quantity: 0.5,
    });
    expect(missingLimitPrice.success).toBe(false);

    const zeroQty = BinanceOrderRequestSchema.safeParse({
      mode: "preview",
      symbol: "BTC",
      side: "BUY",
      type: "MARKET",
      quantity: 0,
    });
    expect(zeroQty.success).toBe(false);
  });

  it("validates UserSettingsSchema and AssessmentRequestSchema", () => {
    expect(
      UserSettingsSchema.parse({
        preferredSymbol: "ETH",
        preferredHorizon: "24h",
        refreshInterval: "60s",
        marketSource: "coingecko",
      }).preferredSymbol
    ).toBe("ETH");

    expect(
      AssessmentRequestSchema.safeParse({
        symbol: "INVALID!",
        source: "auto",
      }).success
    ).toBe(false);

    expect(
      AssessmentRequestSchema.safeParse({
        symbol: "PEPE",
        source: "auto",
      }).success
    ).toBe(true);
  });

  it("maps RIVER to its Binance pair and CoinGecko coin", () => {
    expect(getCoinMeta("RIVER")).toMatchObject({
      name: "River",
      coingeckoId: "river",
      binancePair: "RIVERUSDT",
    });
  });
});
