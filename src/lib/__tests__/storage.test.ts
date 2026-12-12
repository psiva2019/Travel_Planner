import { beforeEach, describe, expect, it } from "vitest";
import {
  addPredictionToHistory,
  clearHistory,
  DEFAULT_SETTINGS,
  loadHistory,
  loadSettings,
  resolveHistoryOutcomes,
  saveSettings,
} from "@/lib/storage";
import type { PredictionRecord } from "@/lib/schemas";

describe("local storage persistence & outcome tracking", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("loads defaults and persists user settings", () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);

    saveSettings({
      preferredSymbol: "ETH",
      enabledSymbols: ["BTC", "ETH", "SOL"],
      preferredHorizon: "7d",
      refreshInterval: "15s",
      newsRefreshInterval: "15m",
      marketSource: "binance",
      orderAllocationPct: 25,
      futuresLeverage: 10,
    });

    expect(loadSettings()).toEqual({
      preferredSymbol: "ETH",
      enabledSymbols: ["BTC", "ETH", "SOL"],
      preferredHorizon: "7d",
      refreshInterval: "15s",
      newsRefreshInterval: "15m",
      marketSource: "binance",
      orderAllocationPct: 25,
      futuresLeverage: 10,
    });
  });

  it("stores prediction history, resolves outcomes, and clears history", () => {
    const record: PredictionRecord = {
      id: "pred_1",
      symbol: "BTC",
      horizon: "1h",
      createdAt: 1000,
      targetAt: 2000,
      entryPrice: 60000,
      predictedPrice: 61000,
      predictedChangePct: 1.67,
      direction: "bullish",
      confidence: 0.6,
      modelType: "statistical-baseline",
      modelLabel: "Experimental Baseline",
      outcomeStatus: "pending",
    };

    addPredictionToHistory(record);
    expect(loadHistory()).toHaveLength(1);

    // Before targetAt, stays pending
    const before = resolveHistoryOutcomes(loadHistory(), { BTC: 62000 }, 1500);
    expect(before.resolvedCount).toBe(0);
    expect(before.updated[0].outcomeStatus).toBe("pending");

    // After targetAt, resolves as hit when price rose
    const after = resolveHistoryOutcomes(loadHistory(), { BTC: 61500 }, 2500);
    expect(after.resolvedCount).toBe(1);
    expect(after.updated[0].outcomeStatus).toBe("hit");
    expect(after.updated[0].actualPrice).toBe(61500);

    clearHistory();
    expect(loadHistory()).toHaveLength(0);
  });
});
