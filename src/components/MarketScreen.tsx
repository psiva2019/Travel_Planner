"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  ExternalLink,
  Newspaper,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";
import type { MarketNewsResult } from "@/lib/market-news";
import { safeReadJson } from "@/lib/http";
import {
  type BinanceMarketType,
  NEWS_REFRESH_INTERVAL_MS,
  type ChartInterval,
  type CryptoSymbol,
  type MarketDataResponse,
  type NewsRefreshInterval,
} from "@/lib/schemas";
import {
  type ChartOpenOrder,
  type ChartTakenTrade,
} from "@/lib/chart-overlays";
import { PriceChart } from "./PriceChart";

interface MarketScreenProps {
  symbol: CryptoSymbol;
  enabledSymbols: CryptoSymbol[];
  onSymbolChange: (symbol: CryptoSymbol) => void;
  interval: ChartInterval;
  onIntervalChange: (interval: ChartInterval) => void;
  marketData: MarketDataResponse | null;
  loading: boolean;
  error: string | null;
  isStale: boolean;
  newsRefreshInterval: NewsRefreshInterval;
  binanceTradingConfigured: boolean;
  onRefresh: () => void;
}

const INTERVALS: ChartInterval[] = ["15m", "1h", "4h", "1d"];

function formatUsd(val: number): string {
  return val.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function formatCompactUsd(val: number): string {
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(2)}M`;
  if (val >= 1_000) return `$${(val / 1_000).toFixed(1)}K`;
  return formatUsd(val);
}

export function MarketScreen({
  symbol,
  enabledSymbols,
  onSymbolChange,
  interval,
  onIntervalChange,
  marketData,
  loading,
  error,
  isStale,
  newsRefreshInterval,
  binanceTradingConfigured,
  onRefresh,
}: MarketScreenProps) {
  const [chartType, setChartType] = useState<"candles" | "area">("candles");
  const [overlayMarketType, setOverlayMarketType] =
    useState<BinanceMarketType>("FUTURES");
  const [chartOrders, setChartOrders] = useState<{
    symbol: CryptoSymbol;
    marketType: BinanceMarketType;
    openOrders: ChartOpenOrder[];
    takenTrades: ChartTakenTrade[];
    error?: string;
  } | null>(null);
  const [news, setNews] = useState<MarketNewsResult | null>(null);
  const [newsLoading, setNewsLoading] = useState(false);

  const loadNews = useCallback(async () => {
    setNewsLoading(true);
    try {
      const res = await fetch(`/api/news?symbol=${symbol}`, { cache: "no-store" });
      const data = await safeReadJson<MarketNewsResult>(res);
      setNews(
        data ?? {
          articles: [],
          available: false,
          error: `News feed returned empty response (HTTP ${res.status})`,
        }
      );
    } catch {
      setNews({
        articles: [],
        available: false,
        error: "Failed to load market news.",
      });
    } finally {
      setNewsLoading(false);
    }
  }, [symbol]);

  useEffect(() => {
    loadNews();
  }, [loadNews]);

  useEffect(() => {
    const ms = NEWS_REFRESH_INTERVAL_MS[newsRefreshInterval];
    if (!ms) return;
    const timer = setInterval(loadNews, ms);
    return () => clearInterval(timer);
  }, [newsRefreshInterval, loadNews]);

  useEffect(() => {
    if (!binanceTradingConfigured) return;

    let active = true;
    const loadChartOrders = async () => {
      try {
        const res = await fetch(
          `/api/binance/orders?marketType=${overlayMarketType}&symbol=${symbol}`,
          { cache: "no-store" }
        );
        const json = await safeReadJson<{
          openOrders?: ChartOpenOrder[];
          takenTrades?: ChartTakenTrade[];
          error?: string;
        }>(res);
        if (!active) return;
        if (!res.ok || !json) {
          setChartOrders({
            symbol,
            marketType: overlayMarketType,
            openOrders: [],
            takenTrades: [],
            error:
              json?.error ?? `Failed to load Binance orders (HTTP ${res.status})`,
          });
          return;
        }

        const pair = `${symbol}USDT`;
        setChartOrders({
          symbol,
          marketType: overlayMarketType,
          openOrders: (json.openOrders ?? []).filter(
            (order) => order.pair === pair
          ),
          takenTrades: (json.takenTrades ?? []).filter(
            (trade) => trade.pair === pair
          ),
        });
      } catch (err) {
        if (!active) return;
        setChartOrders({
          symbol,
          marketType: overlayMarketType,
          openOrders: [],
          takenTrades: [],
          error:
            err instanceof Error
              ? err.message
              : "Could not load Binance orders.",
        });
      }
    };

    void loadChartOrders();
    const timer = setInterval(loadChartOrders, 30_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [binanceTradingConfigured, overlayMarketType, symbol]);

  const currentChartOrders =
    chartOrders?.symbol === symbol &&
    chartOrders.marketType === overlayMarketType
      ? chartOrders
      : null;
  const openOrders = currentChartOrders?.openOrders ?? [];
  const takenTrades = currentChartOrders?.takenTrades ?? [];

  const activeMarketData =
    marketData?.ticker.symbol === symbol ? marketData : null;
  const ticker = activeMarketData?.ticker;
  const isUp = (ticker?.changePercent24h ?? 0) >= 0;

  return (
    <section aria-label="Market overview" className="space-y-3">
      {/* Asset selector + Refresh */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Select cryptocurrency"
          className="flex flex-wrap gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1"
        >
          {enabledSymbols.map((coin) => {
            const active = symbol === coin;
            return (
              <button
                key={coin}
                type="button"
                onClick={() => onSymbolChange(coin)}
                aria-pressed={active}
                className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {coin}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={loading}
          aria-label="Refresh market data"
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 text-xs font-medium text-slate-200 transition hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>{loading ? "Refreshing" : "Refresh"}</span>
        </button>
      </div>

      {/* Error banner */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div className="space-y-1">
              <p className="font-semibold">Live market data unavailable</p>
              <p className="text-rose-200/80">{error}</p>
            </div>
          </div>
        </div>
      )}

      {/* Stale / Fallback notice */}
      {isStale && ticker && (
        <div
          role="status"
          className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-950/30 px-3 py-2 text-xs text-amber-200"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-400" />
          <span>Market data may be stale. Tap Refresh to fetch latest quotes.</span>
        </div>
      )}

      {activeMarketData?.fallbackUsed && (
        <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 px-3 py-2 text-[11px] text-sky-200">
          Using{" "}
          <span className="font-semibold">
            {activeMarketData.sourceUsed === "coingecko"
              ? "CoinGecko"
              : "Binance Futures"}
          </span>{" "}
          live feed ({activeMarketData.fallbackReason}).
        </div>
      )}

      {/* Market summary card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
        {ticker ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium uppercase tracking-wider text-slate-400">
                    {ticker.pair}
                  </span>
                  <span className="rounded-md bg-slate-800 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-300">
                    {ticker.source}
                  </span>
                </div>
                <p className="mt-1 text-2xl font-bold tracking-tight text-white tabular-nums">
                  {formatUsd(ticker.price)}
                </p>
              </div>

              <div
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1 text-xs font-semibold tabular-nums ${
                  isUp
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-rose-500/15 text-rose-300"
                }`}
              >
                {isUp ? (
                  <TrendingUp className="h-3.5 w-3.5" />
                ) : (
                  <TrendingDown className="h-3.5 w-3.5" />
                )}
                <span>
                  {isUp ? "+" : ""}
                  {ticker.changePercent24h.toFixed(2)}%
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
              <div className="rounded-xl bg-slate-950/60 p-2.5">
                <span className="block text-[11px] text-slate-400">24h Change</span>
                <span
                  className={`mt-0.5 block font-semibold tabular-nums ${
                    isUp ? "text-emerald-300" : "text-rose-300"
                  }`}
                >
                  {isUp ? "+" : ""}
                  {formatUsd(ticker.change24h)}
                </span>
              </div>

              <div className="rounded-xl bg-slate-950/60 p-2.5">
                <span className="block text-[11px] text-slate-400">24h Volume</span>
                <span className="mt-0.5 block font-semibold text-slate-100 tabular-nums">
                  {formatCompactUsd(ticker.quoteVolume24h)}
                </span>
              </div>

              <div className="rounded-xl bg-slate-950/60 p-2.5">
                <span className="block text-[11px] text-slate-400">24h High</span>
                <span className="mt-0.5 block font-semibold text-slate-100 tabular-nums">
                  {formatUsd(ticker.high24h)}
                </span>
              </div>

              <div className="rounded-xl bg-slate-950/60 p-2.5">
                <span className="block text-[11px] text-slate-400">24h Low</span>
                <span className="mt-0.5 block font-semibold text-slate-100 tabular-nums">
                  {formatUsd(ticker.low24h)}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>
                Base Vol: {ticker.volume24h.toLocaleString("en-US", { maximumFractionDigits: 1 })}{" "}
                {ticker.symbol}
              </span>
              <span>
                Updated {new Date(ticker.updatedAt).toLocaleTimeString()}
              </span>
            </div>
          </>
        ) : (
          <div className="py-6 text-center text-xs text-slate-400">
            {loading ? "Fetching live market summary..." : "No live market quote loaded."}
          </div>
        )}
      </div>

      {/* Chart Controls */}
      <div className="flex items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Chart timeframe"
          className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-0.5"
        >
          {INTERVALS.map((tf) => {
            const active = interval === tf;
            return (
              <button
                key={tf}
                type="button"
                onClick={() => onIntervalChange(tf)}
                aria-pressed={active}
                className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-medium ${
                  active
                    ? "bg-sky-500/20 text-sky-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {tf}
              </button>
            );
          })}
        </div>

        <div
          role="group"
          aria-label="Chart style"
          className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-0.5"
        >
          {(["candles", "area"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setChartType(mode)}
              aria-pressed={chartType === mode}
              className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-medium capitalize ${
                chartType === mode
                  ? "bg-slate-800 text-white"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {mode === "area" ? "Line" : "Candles"}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="text-slate-400">Order chart overlay</span>
        {binanceTradingConfigured ? (
          <div
            role="group"
            aria-label="Order overlay market"
            className="inline-flex rounded-lg border border-slate-800 bg-slate-900 p-0.5"
          >
            {(["FUTURES", "SPOT"] as const).map((marketType) => (
              <button
                key={marketType}
                type="button"
                onClick={() => setOverlayMarketType(marketType)}
                aria-pressed={overlayMarketType === marketType}
                className={`min-h-[28px] rounded-md px-2.5 font-medium ${
                  overlayMarketType === marketType
                    ? "bg-sky-500/20 text-sky-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {marketType === "FUTURES" ? "Futures" : "Spot"}
              </button>
            ))}
          </div>
        ) : (
          <span className="text-slate-500">
            Add Binance keys in Settings to view orders
          </span>
        )}
      </div>

      <PriceChart
        candles={activeMarketData?.candles ?? []}
        chartType={chartType}
        openOrders={binanceTradingConfigured ? openOrders : []}
        takenTrades={binanceTradingConfigured ? takenTrades : []}
        loading={loading}
      />
      {binanceTradingConfigured && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-400">
          <span>
            {openOrders.length} open orders · {takenTrades.length} recent fills
          </span>
          {currentChartOrders?.error && (
            <span role="status" className="text-amber-300">
              {currentChartOrders.error}
            </span>
          )}
          <span>
            <span className="text-sky-300">— Limit</span>
            {" · "}
            <span className="text-emerald-300">- - TP</span>
            {" · "}
            <span className="text-rose-300">- - SL</span>
            {" · B/S = filled trade"}
          </span>
        </div>
      )}

      {/* Scrollable Market News */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Newspaper className="h-4 w-4 text-sky-400" />
            <h2 className="text-xs font-semibold text-white">
              {symbol} Market News
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-slate-400">
              {newsLoading
                ? "Loading..."
                : news?.available
                  ? `${news.articles.length} headlines · ${newsRefreshInterval}`
                  : "Unavailable"}
            </span>
            <button
              type="button"
              onClick={loadNews}
              disabled={newsLoading}
              aria-label="Refresh market news"
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3 w-3 ${newsLoading ? "animate-spin" : ""}`}
              />
            </button>
          </div>
        </div>

        {newsLoading && !news ? (
          <p className="py-4 text-center text-xs text-slate-400">
            Fetching live crypto news...
          </p>
        ) : !news?.available || news.articles.length === 0 ? (
          <p className="py-3 text-xs text-amber-300/90">
            {news?.error ?? "No live news headlines available right now."}
          </p>
        ) : (
          <ul
            aria-label={`${symbol} market news`}
            className="max-h-60 space-y-2 overflow-y-auto pr-1"
          >
            {news.articles.map((item, idx) => (
              <li key={`${item.url}-${idx}`}>
                <a
                  href={item.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block rounded-xl border border-slate-800/80 bg-slate-950/60 p-2.5 transition hover:border-slate-700 hover:bg-slate-900"
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-medium leading-snug text-slate-100 line-clamp-2">
                      {item.title}
                    </p>
                    <ExternalLink className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
                  </div>
                  <div className="mt-1 flex items-center justify-between text-[10px] text-slate-400">
                    <span>{item.source}</span>
                    <span>
                      {item.publishedAt > 0
                        ? new Date(item.publishedAt).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })
                        : ""}
                    </span>
                  </div>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
