"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { safeReadJson } from "@/lib/http";
import type { BinanceMarketType, CryptoSymbol } from "@/lib/schemas";

interface OpenOrderItem {
  orderId: string;
  pair: string;
  side: string;
  positionSide: string;
  type: string;
  price: number;
  origQty: number;
  executedQty: number;
  status: string;
  time: number;
  isAlgo: boolean;
}

interface PositionItem {
  pair: string;
  side: string;
  positionSide: string;
  quantity: number;
  entryPrice: number;
  markPrice: number;
  unrealizedPnl: number;
  leverage: number;
}

interface TakenTradeItem {
  id: string;
  orderId: string;
  pair: string;
  side: string;
  price: number;
  qty: number;
  quoteQty: number;
  realizedPnl: number;
  commission: number;
  commissionAsset: string;
  time: number;
}

interface OrdersResponse {
  marketType: BinanceMarketType;
  openOrders: OpenOrderItem[];
  positions: PositionItem[];
  takenTrades: TakenTradeItem[];
  warnings?: string[];
  summary: {
    totalUnrealizedPnl: number;
    totalRealizedPnl: number;
    netPnl: number;
  };
  error?: string;
}

interface OrdersFetchResult {
  ok: boolean;
  status: number;
  data: OrdersResponse | null;
}

const inFlightOrdersRequests = new Map<
  string,
  Promise<OrdersFetchResult>
>();

function fetchOrdersOnce(url: string): Promise<OrdersFetchResult> {
  const existing = inFlightOrdersRequests.get(url);
  if (existing) return existing;

  const request = fetch(url, { cache: "no-store" })
    .then(async (res) => ({
      ok: res.ok,
      status: res.status,
      data: await safeReadJson<OrdersResponse>(res),
    }))
    .finally(() => {
      inFlightOrdersRequests.delete(url);
    });

  inFlightOrdersRequests.set(url, request);
  return request;
}

export function OrdersScreen({
  enabledSymbols,
}: {
  enabledSymbols: CryptoSymbol[];
}) {
  const [marketType, setMarketType] = useState<BinanceMarketType>("FUTURES");
  const [symbolFilter, setSymbolFilter] = useState<"ALL" | CryptoSymbol>("ALL");
  const [data, setData] = useState<OrdersResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const symbolsQuery = enabledSymbols.join(",");
      const { ok, status, data: json } = await fetchOrdersOnce(
        `/api/binance/orders?marketType=${marketType}&symbol=${symbolFilter}&symbols=${encodeURIComponent(symbolsQuery)}`
      );
      if (!ok || !json) {
        setError(json?.error ?? `Failed to load orders (HTTP ${status})`);
        setData(null);
        return;
      }
      setData(json);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error loading orders."
      );
    } finally {
      setLoading(false);
    }
  }, [marketType, symbolFilter, enabledSymbols]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  async function handleCancelOrder(order: OpenOrderItem) {
    setCancellingId(order.orderId);
    setError(null);
    try {
      const res = await fetch("/api/binance/orders", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          marketType,
          pair: order.pair,
          orderId: order.orderId,
          isAlgo: order.isAlgo,
        }),
      });
      const json = await safeReadJson<{ error?: string }>(res);
      if (!res.ok) {
        setError(json?.error ?? `Cancel failed (HTTP ${res.status})`);
        return;
      }
      setConfirmCancelId(null);
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to cancel order.");
    } finally {
      setCancellingId(null);
    }
  }

  return (
    <section aria-label="Binance orders and PnL" className="space-y-3">
      {/* Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-0.5">
          {(["FUTURES", "SPOT"] as const).map((mt) => (
            <button
              key={mt}
              type="button"
              onClick={() => setMarketType(mt)}
              aria-pressed={marketType === mt}
              className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold ${
                marketType === mt
                  ? "bg-sky-500/20 text-sky-300"
                  : "text-slate-400"
              }`}
            >
              {mt === "FUTURES" ? "Futures" : "Spot"}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="flex flex-wrap rounded-xl border border-slate-800 bg-slate-900 p-0.5">
            {(["ALL", ...enabledSymbols] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSymbolFilter(s)}
                aria-pressed={symbolFilter === s}
                className={`min-h-[32px] rounded-lg px-2 text-[11px] font-medium ${
                  symbolFilter === s
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-slate-400"
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={loadOrders}
            disabled={loading}
            aria-label="Refresh orders and PnL"
            className="inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{error}</span>
        </div>
      )}
      {data?.warnings && data.warnings.length > 0 && (
        <div
          role="status"
          className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200"
        >
          Some Binance data could not be loaded:
          <ul className="mt-1 list-inside list-disc">
            {data.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {/* PnL Summary */}
      {data && marketType === "FUTURES" && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
          <h2 className="text-xs font-semibold text-slate-300">
            Futures Profit &amp; Loss (USDT)
          </h2>
          <div className="grid grid-cols-3 gap-2 text-center text-xs">
            <div className="rounded-xl bg-slate-950/60 p-2">
              <span className="block text-[10px] text-slate-400">Unrealized</span>
              <span
                className={`font-bold tabular-nums ${
                  data.summary.totalUnrealizedPnl >= 0
                    ? "text-emerald-300"
                    : "text-rose-300"
                }`}
              >
                {data.summary.totalUnrealizedPnl >= 0 ? "+" : ""}
                ${data.summary.totalUnrealizedPnl.toFixed(2)}
              </span>
            </div>
            <div className="rounded-xl bg-slate-950/60 p-2">
              <span className="block text-[10px] text-slate-400">Realized</span>
              <span
                className={`font-bold tabular-nums ${
                  data.summary.totalRealizedPnl >= 0
                    ? "text-emerald-300"
                    : "text-rose-300"
                }`}
              >
                {data.summary.totalRealizedPnl >= 0 ? "+" : ""}
                ${data.summary.totalRealizedPnl.toFixed(2)}
              </span>
            </div>
            <div className="rounded-xl bg-slate-950/60 p-2">
              <span className="block text-[10px] text-slate-400">Net PnL</span>
              <span
                className={`font-bold tabular-nums ${
                  data.summary.netPnl >= 0 ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {data.summary.netPnl >= 0 ? "+" : ""}
                ${data.summary.netPnl.toFixed(2)}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Open Positions */}
      {data && data.positions.length > 0 && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5">
          <h2 className="text-xs font-semibold text-white">
            Open Positions ({data.positions.length})
          </h2>
          <div className="space-y-2">
            {data.positions.map((pos, idx) => (
              <div
                key={`${pos.pair}-${pos.positionSide}-${idx}`}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">
                    {pos.pair} · {pos.side} ({pos.leverage}x)
                  </span>
                  <span
                    className={`font-bold tabular-nums ${
                      pos.unrealizedPnl >= 0
                        ? "text-emerald-300"
                        : "text-rose-300"
                    }`}
                  >
                    {pos.unrealizedPnl >= 0 ? "+" : ""}$
                    {pos.unrealizedPnl.toFixed(2)}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1 text-[11px] text-slate-400">
                  <span>Qty: {pos.quantity}</span>
                  <span>Entry: ${pos.entryPrice.toLocaleString()}</span>
                  <span>Mark: ${pos.markPrice.toLocaleString()}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Open Orders (with Cancel) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5">
        <h2 className="text-xs font-semibold text-white">
          Open Orders ({data?.openOrders.length ?? 0})
        </h2>

        {loading && !data ? (
          <p className="py-4 text-center text-xs text-slate-400">
            Loading open orders...
          </p>
        ) : !data || data.openOrders.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-500">
            No open orders found.
          </p>
        ) : (
          <div className="space-y-2">
            {data.openOrders.map((o) => (
              <div
                key={`${o.orderId}-${o.isAlgo ? "algo" : "reg"}`}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-white">{o.pair}</span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        o.side === "BUY"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-rose-500/15 text-rose-300"
                      }`}
                    >
                      {o.side}
                    </span>
                    <span className="text-[10px] text-slate-400">{o.type}</span>
                  </div>
                  <span className="text-[10px] text-amber-300">{o.status}</span>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
                  <span>Price: ${o.price.toLocaleString()}</span>
                  <span>
                    Qty: {o.origQty} (Filled: {o.executedQty})
                  </span>
                </div>

                {confirmCancelId === o.orderId ? (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setConfirmCancelId(null)}
                      className="min-h-[34px] rounded-lg border border-slate-700 bg-slate-800 text-[11px] font-medium text-slate-200"
                    >
                      Keep Order
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCancelOrder(o)}
                      disabled={cancellingId === o.orderId}
                      className="min-h-[34px] rounded-lg bg-rose-500 text-[11px] font-semibold text-white disabled:opacity-50"
                    >
                      {cancellingId === o.orderId
                        ? "Cancelling..."
                        : "Confirm Cancel"}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmCancelId(o.orderId)}
                    className="flex w-full min-h-[34px] items-center justify-center gap-1.5 rounded-lg border border-rose-500/30 bg-rose-950/30 text-[11px] font-medium text-rose-200 hover:bg-rose-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Cancel Order</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Taken Orders / Filled Trades */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5">
        <h2 className="text-xs font-semibold text-white">
          Taken Orders / Recent Fills ({data?.takenTrades.length ?? 0})
        </h2>

        {!data || data.takenTrades.length === 0 ? (
          <p className="py-3 text-center text-xs text-slate-500">
            No recent filled trades found.
          </p>
        ) : (
          <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
            {data.takenTrades.map((t) => (
              <div
                key={t.id}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">
                    {t.pair} · {t.side}
                  </span>
                  {marketType === "FUTURES" ? (
                    <span
                      className={`font-semibold tabular-nums ${
                        t.realizedPnl >= 0 ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      PnL: {t.realizedPnl >= 0 ? "+" : ""}$
                      {t.realizedPnl.toFixed(2)}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-300 tabular-nums">
                      ${t.quoteQty.toFixed(2)}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                  <span>
                    {t.qty} @ ${t.price.toLocaleString()}
                  </span>
                  <span>
                    Fee: {t.commission} {t.commissionAsset} ·{" "}
                    {t.time > 0 ? new Date(t.time).toLocaleString() : ""}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
