import type { Candle } from "./schemas";

export interface ChartOpenOrder {
  orderId: string;
  pair: string;
  side: string;
  type: string;
  price: number;
  origQty: number;
  executedQty: number;
  isAlgo: boolean;
}

export interface ChartTakenTrade {
  id: string;
  pair: string;
  side: string;
  price: number;
  qty: number;
  time: number;
}

export interface ChartOrderLine {
  id: string;
  price: number;
  title: string;
  color: string;
  style: "solid" | "dashed";
}

export interface ChartTradeMarker {
  id: string;
  time: number;
  price: number;
  side: "BUY" | "SELL";
}

export function buildChartOrderLines(
  orders: ChartOpenOrder[]
): ChartOrderLine[] {
  return orders.flatMap((order) => {
    if (!Number.isFinite(order.price) || order.price <= 0) return [];

    const type = order.type.toUpperCase();
    const kind = type.includes("TAKE_PROFIT")
      ? "TP"
      : type.includes("STOP")
        ? "SL"
        : type === "LIMIT"
          ? `${order.side} LIMIT`
          : `${order.side} ${type}`;
    const color =
      kind === "TP"
        ? "#10b981"
        : kind === "SL"
          ? "#f43f5e"
          : kind.includes("LIMIT")
            ? "#38bdf8"
            : "#a78bfa";

    return [{
      id: `${order.orderId}-${order.isAlgo ? "algo" : "regular"}`,
      price: order.price,
      title: `${kind} · ${order.executedQty}/${order.origQty}`,
      color,
      style: kind === "TP" || kind === "SL" ? "dashed" : "solid",
    }];
  });
}

export function buildChartTradeMarkers(
  trades: ChartTakenTrade[],
  candles: Candle[]
): ChartTradeMarker[] {
  if (candles.length === 0) return [];

  const sortedCandles = [...candles].sort((a, b) => a.time - b.time);
  const firstTime = sortedCandles[0].time;
  const lastTime = sortedCandles[sortedCandles.length - 1].time;

  return trades.flatMap((trade) => {
    const time = Math.floor(trade.time / 1000);
    if (
      !Number.isFinite(time) ||
      time < firstTime ||
      time > lastTime ||
      !Number.isFinite(trade.price) ||
      trade.price <= 0
    ) {
      return [];
    }

    const candleTime = sortedCandles.reduce((closest, candle) =>
      Math.abs(candle.time - time) < Math.abs(closest.time - time)
        ? candle
        : closest
    ).time;

    return [{
      id: trade.id,
      time: candleTime,
      price: trade.price,
      side: trade.side.toUpperCase() === "BUY" ? "BUY" : "SELL",
    }];
  });
}
