import { describe, expect, it } from "vitest";
import {
  calculateATR,
  calculateBollingerBands,
  calculateEMA,
  calculateMACD,
  calculateRSI,
  calculateSMA,
  computeExperimentalBaselinePrediction,
  computeSupportResistanceAndLevels,
  computeTechnicalSummary,
} from "@/lib/indicators";
import type { Candle } from "@/lib/schemas";

function makeCandles(closes: number[]): Candle[] {
  return closes.map((close, idx) => ({
    time: 1_700_000_000 + idx * 3600,
    open: close * 0.995,
    high: close * 1.01,
    low: close * 0.99,
    close,
    volume: 100 + idx,
  }));
}

describe("technical indicators", () => {
  it("computes SMA and EMA accurately", () => {
    expect(calculateSMA([10, 20, 30, 40], 2)).toBe(35);
    expect(calculateSMA([10], 5)).toBeNull();
    const ema = calculateEMA([10, 12, 14, 16, 18], 3);
    expect(ema).not.toBeNull();
    expect(ema!).toBeGreaterThan(15);
  });

  it("computes RSI(14) in valid range 0..100", () => {
    const rising = Array.from({ length: 30 }, (_, i) => 100 + i * 2);
    const rsiUp = calculateRSI(rising, 14);
    expect(rsiUp).toBe(100);

    const flat = Array.from({ length: 30 }, () => 100);
    expect(calculateRSI(flat, 14)).toBe(50);

    expect(calculateRSI([100, 101], 14)).toBeNull();
  });

  it("computes MACD, Bollinger Bands, ATR, and TechnicalSummary", () => {
    const closes = Array.from(
      { length: 60 },
      (_, i) => 50000 + Math.sin(i / 4) * 800 + i * 40
    );
    const candles = makeCandles(closes);

    const macd = calculateMACD(closes);
    expect(macd).not.toBeNull();
    expect(Number.isFinite(macd!.histogram)).toBe(true);

    const bb = calculateBollingerBands(closes);
    expect(bb).not.toBeNull();
    expect(bb!.upper).toBeGreaterThan(bb!.middle);
    expect(bb!.middle).toBeGreaterThan(bb!.lower);

    const atr = calculateATR(candles);
    expect(atr).not.toBeNull();
    expect(atr!).toBeGreaterThan(0);

    const summary = computeTechnicalSummary("BTC", "1h", candles, 1_700_100_000_000);
    expect(summary.symbol).toBe("BTC");
    expect(summary.signals.length).toBeGreaterThanOrEqual(5);
    expect(["bullish", "bearish", "neutral"]).toContain(summary.overallBias);
  });

  it("computes experimental baseline prediction with pending status", () => {
    const closes = Array.from({ length: 50 }, (_, i) => 3000 + i * 5);
    const candles = makeCandles(closes);
    const pred = computeExperimentalBaselinePrediction("ETH", "4h", candles, 1000);
    expect(pred.symbol).toBe("ETH");
    expect(pred.horizon).toBe("4h");
    expect(pred.outcomeStatus).toBe("pending");
    expect(pred.modelType).toBe("statistical-baseline");
    expect(pred.targetAt).toBe(1000 + 4 * 60 * 60 * 1000);
  });

  it("computes support/resistance LIMIT entry, TP, and SL for BUY and SELL", () => {
    const closes = Array.from(
      { length: 50 },
      (_, i) => 60000 + Math.sin(i / 3) * 600 + i * 25
    );
    const candles = makeCandles(closes);
    const currentPrice = closes[closes.length - 1];
    const tech = computeTechnicalSummary("BTC", "1h", candles);

    const buyPlan = computeSupportResistanceAndLevels(
      candles,
      currentPrice,
      "BUY",
      tech,
      "4h"
    );
    expect(buyPlan.orderType).toBe("LIMIT");
    expect(buyPlan.limitEntryPrice).toBeLessThanOrEqual(currentPrice);
    expect(buyPlan.stopLossPrice).toBeLessThan(buyPlan.limitEntryPrice);
    expect(buyPlan.takeProfitPrice).toBeGreaterThan(buyPlan.limitEntryPrice);
    expect(buyPlan.riskRewardRatio).toBeGreaterThanOrEqual(2.5);

    const sellPlan = computeSupportResistanceAndLevels(
      candles,
      currentPrice,
      "SELL",
      tech,
      "4h"
    );
    expect(sellPlan.orderType).toBe("LIMIT");
    expect(sellPlan.limitEntryPrice).toBeGreaterThanOrEqual(currentPrice);
    expect(sellPlan.stopLossPrice).toBeGreaterThan(sellPlan.limitEntryPrice);
    expect(sellPlan.takeProfitPrice).toBeLessThan(sellPlan.limitEntryPrice);
    expect(sellPlan.riskRewardRatio).toBeGreaterThanOrEqual(2.5);
  });
});
