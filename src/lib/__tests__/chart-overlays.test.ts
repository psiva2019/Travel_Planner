import { describe, expect, it } from "vitest";
import {
  buildChartOrderLines,
  buildChartTradeMarkers,
  type ChartOpenOrder,
  type ChartTakenTrade,
} from "@/lib/chart-overlays";

describe("chart order overlays", () => {
  it("creates distinct limit, take-profit, and stop-loss price lines", () => {
    const orders: ChartOpenOrder[] = [
      {
        orderId: "limit-1",
        pair: "RIVERUSDT",
        side: "BUY",
        type: "LIMIT",
        price: 1.2,
        origQty: 10,
        executedQty: 2,
        isAlgo: false,
      },
      {
        orderId: "tp-1",
        pair: "RIVERUSDT",
        side: "SELL",
        type: "TAKE_PROFIT_MARKET",
        price: 1.5,
        origQty: 8,
        executedQty: 0,
        isAlgo: true,
      },
      {
        orderId: "sl-1",
        pair: "RIVERUSDT",
        side: "SELL",
        type: "STOP_MARKET",
        price: 1.1,
        origQty: 8,
        executedQty: 0,
        isAlgo: true,
      },
    ];

    expect(buildChartOrderLines(orders).map((line) => line.title)).toEqual([
      "BUY LIMIT · 2/10",
      "TP · 0/8",
      "SL · 0/8",
    ]);
  });

  it("maps filled trades to nearest visible candle and omits out-of-range fills", () => {
    const trades: ChartTakenTrade[] = [
      {
        id: "fill-1",
        pair: "RIVERUSDT",
        side: "BUY",
        price: 1.25,
        qty: 3,
        time: 3_600_000,
      },
      {
        id: "fill-old",
        pair: "RIVERUSDT",
        side: "SELL",
        price: 1.3,
        qty: 1,
        time: 1_000,
      },
    ];
    const candles = [
      { time: 3600, open: 1.2, high: 1.3, low: 1.1, close: 1.25, volume: 5 },
      { time: 7200, open: 1.25, high: 1.4, low: 1.2, close: 1.3, volume: 6 },
    ];

    expect(buildChartTradeMarkers(trades, candles)).toEqual([
      { id: "fill-1", time: 3600, price: 1.25, side: "BUY" },
    ]);
  });
});
