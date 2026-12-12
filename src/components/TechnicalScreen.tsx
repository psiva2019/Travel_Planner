"use client";

import { useMemo } from "react";
import { Activity, AlertTriangle, RefreshCw } from "lucide-react";
import { computeTechnicalSummary } from "@/lib/indicators";
import type {
  ChartInterval,
  CryptoSymbol,
  MarketDataResponse,
} from "@/lib/schemas";

interface TechnicalScreenProps {
  symbol: CryptoSymbol;
  enabledSymbols: CryptoSymbol[];
  onSymbolChange: (symbol: CryptoSymbol) => void;
  interval: ChartInterval;
  onIntervalChange: (interval: ChartInterval) => void;
  marketData: MarketDataResponse | null;
  loading: boolean;
  error: string | null;
  isStale: boolean;
  onRefresh: () => void;
}

const INTERVALS: ChartInterval[] = ["15m", "1h", "4h", "1d"];

export function TechnicalScreen({
  symbol,
  enabledSymbols,
  onSymbolChange,
  interval,
  onIntervalChange,
  marketData,
  loading,
  error,
  isStale,
  onRefresh,
}: TechnicalScreenProps) {
  const summary = useMemo(() => {
    if (!marketData || marketData.candles.length === 0) return null;
    return computeTechnicalSummary(symbol, interval, marketData.candles);
  }, [marketData, symbol, interval]);

  return (
    <section aria-label="Technical analysis" className="space-y-3">
      {/* Header controls */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Select cryptocurrency"
          className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1"
        >
          {enabledSymbols.map((coin) => (
            <button
              key={coin}
              type="button"
              onClick={() => onSymbolChange(coin)}
              aria-pressed={symbol === coin}
              className={`min-h-[34px] rounded-lg px-2.5 text-xs font-semibold ${
                symbol === coin
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {coin}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-0.5">
            {INTERVALS.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onIntervalChange(tf)}
                aria-pressed={interval === tf}
                className={`min-h-[32px] rounded-lg px-2 text-[11px] font-medium ${
                  interval === tf
                    ? "bg-sky-500/20 text-sky-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            aria-label="Refresh technical indicators"
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {isStale && summary && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-xs text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>Indicators computed from stale candle data. Tap refresh.</span>
        </div>
      )}

      {!summary ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 text-center text-xs text-slate-400">
          {loading
            ? "Computing technical indicators..."
            : "No candle data available to compute technical indicators."}
        </div>
      ) : (
        <>
          {/* Overall Bias Summary */}
          <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-sky-400" />
                <span className="text-xs font-semibold text-slate-200">
                  Indicator Summary ({summary.timeframe})
                </span>
              </div>
              <span
                className={`rounded-xl px-2.5 py-1 text-xs font-semibold uppercase ${
                  summary.overallBias === "bullish"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : summary.overallBias === "bearish"
                      ? "bg-rose-500/15 text-rose-300"
                      : "bg-slate-700/60 text-slate-200"
                }`}
              >
                {summary.overallBias}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="rounded-xl bg-emerald-500/10 p-2">
                <span className="block text-base font-bold text-emerald-300 tabular-nums">
                  {summary.bullishCount}
                </span>
                <span className="text-[10px] text-emerald-200/80">Bullish</span>
              </div>
              <div className="rounded-xl bg-slate-800/70 p-2">
                <span className="block text-base font-bold text-slate-200 tabular-nums">
                  {summary.neutralCount}
                </span>
                <span className="text-[10px] text-slate-400">Neutral</span>
              </div>
              <div className="rounded-xl bg-rose-500/10 p-2">
                <span className="block text-base font-bold text-rose-300 tabular-nums">
                  {summary.bearishCount}
                </span>
                <span className="text-[10px] text-rose-200/80">Bearish</span>
              </div>
            </div>
          </div>

          {/* Individual Indicator Cards */}
          <div className="space-y-2">
            {summary.signals.map((sig) => (
              <div
                key={sig.name}
                className="rounded-2xl border border-slate-800 bg-slate-900/70 p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-100">
                    {sig.name}
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-200 tabular-nums">
                      {sig.value}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        sig.bias === "bullish"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : sig.bias === "bearish"
                            ? "bg-rose-500/15 text-rose-300"
                            : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {sig.bias}
                    </span>
                  </div>
                </div>
                <p className="mt-1 text-[11px] text-slate-400">
                  {sig.interpretation}
                </p>
              </div>
            ))}
          </div>

          <p className="px-1 text-[11px] text-slate-500">
            Technical indicators reflect historical price action only and are not
            financial advice.
          </p>
        </>
      )}
    </section>
  );
}
