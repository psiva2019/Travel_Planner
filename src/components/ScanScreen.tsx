"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Award,
  Brain,
  Newspaper,
  Radar,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { safeReadJson } from "@/lib/http";
import type {
  AiScanResponse,
  ChartInterval,
  CryptoSymbol,
  ScannerContext,
  TabId,
} from "@/lib/schemas";

type ScanResponse = AiScanResponse & { error?: string };

interface ScanScreenProps {
  enabledSymbols: CryptoSymbol[];
  onSelectCoinForTab: (symbol: CryptoSymbol, tab: TabId) => void;
  onScanComplete: (ctx: ScannerContext) => void;
}

function formatVol(val: number): string {
  if (val >= 1_000_000_000) return `$${(val / 1_000_000_000).toFixed(2)}B`;
  if (val >= 1_000_000) return `$${(val / 1_000_000).toFixed(1)}M`;
  return `$${val.toLocaleString()}`;
}

const SCAN_INTERVALS: Array<{ id: ChartInterval; label: string }> = [
  { id: "15m", label: "15m (Scalp)" },
  { id: "1h", label: "1h (Intraday)" },
  { id: "4h", label: "4h (Swing)" },
  { id: "1d", label: "1d (Daily)" },
];

export function ScanScreen({
  enabledSymbols,
  onSelectCoinForTab,
  onScanComplete,
}: ScanScreenProps) {
  const [interval, setInterval] = useState<ChartInterval>("1h");
  const [useAi, setUseAi] = useState(true);
  const [data, setData] = useState<ScanResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runScan = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const symbolsParam = encodeURIComponent(enabledSymbols.join(","));
      const res = await fetch(
        `/api/market/scan?limit=10&interval=${interval}&symbols=${symbolsParam}&ai=${useAi}`,
        { cache: "no-store" }
      );
      const json = await safeReadJson<ScanResponse>(res);
      if (!res.ok || !json) {
        setError(json?.error ?? `Coin scan failed (HTTP ${res.status})`);
        return;
      }
      setData(json);

      if (json.bestCoin) {
        const top3 = json.coins
          .slice(0, 3)
          .map(
            (c) =>
              `${c.symbol} (score ${c.score}, vol ${formatVol(c.quoteVolume24h)}, ${c.overallBias})`
          )
          .join("; ");
        onScanComplete({
          scannedAt: json.scannedAt,
          bestSymbol: json.bestCoin.symbol,
          bestScore: json.bestCoin.score,
          bestBias: json.bestCoin.overallBias,
          bestVolume24h: json.bestCoin.quoteVolume24h,
          topSummary: top3,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Network error scanning coins."
      );
    } finally {
      setLoading(false);
    }
  }, [onScanComplete, interval, enabledSymbols, useAi]);

  useEffect(() => {
    runScan();
  }, [runScan]);

  return (
    <section aria-label="Binance high-volume coin scanner" className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Radar className="h-4 w-4 text-sky-400" />
          <div>
            <h2 className="text-sm font-semibold text-white">
              Binance Volume &amp; Entry Scanner
            </h2>
            <p className="text-[11px] text-slate-400">
              Ranks top USDT pairs by 24h volume + {interval} technicals
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <select
            aria-label="Scan timeframe"
            value={interval}
            onChange={(e) => setInterval(e.target.value as ChartInterval)}
            className="min-h-[38px] rounded-xl border border-slate-800 bg-slate-900 px-2.5 text-xs text-slate-100"
          >
            {SCAN_INTERVALS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setUseAi((v) => !v)}
            aria-pressed={useAi}
            title="Combine live news + technicals with the AI model"
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition ${
              useAi
                ? "border-sky-500/50 bg-sky-500/15 text-sky-300"
                : "border-slate-800 bg-slate-900 text-slate-400"
            }`}
          >
            <Brain className="h-3.5 w-3.5" />
            <span>AI</span>
          </button>
          <button
            type="button"
            onClick={runScan}
            disabled={loading}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>{loading ? "Scanning..." : "Scan"}</span>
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

      {/* AI News + Technical Analysis */}
      {data?.ai && (
        <div className="rounded-2xl border border-sky-500/40 bg-sky-950/20 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-sky-300">
              <Brain className="h-4 w-4" />
              <span>AI News + Technical Analysis</span>
            </div>
            <span
              className={`rounded-lg px-2 py-0.5 text-[10px] font-bold uppercase ${
                data.ai.newsSentiment === "bullish"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : data.ai.newsSentiment === "bearish"
                    ? "bg-rose-500/20 text-rose-300"
                    : "bg-slate-700/60 text-slate-200"
              }`}
            >
              News {data.ai.newsSentiment}
            </span>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-200">
            {data.ai.marketSummary}
          </p>

          <div className="space-y-2">
            {data.ai.picks.map((pick) => (
              <div
                key={pick.symbol}
                className="rounded-xl border border-slate-800 bg-slate-950/60 p-2.5 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-bold text-white">
                      {pick.symbol}/USDT
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        pick.action === "LONG"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : pick.action === "SHORT"
                            ? "bg-rose-500/15 text-rose-300"
                            : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {pick.action}
                    </span>
                  </div>
                  <span className="text-[10px] font-semibold text-sky-300 tabular-nums">
                    {Math.round(pick.confidence * 100)}% conf
                  </span>
                </div>
                <p className="text-[11px] text-slate-300">{pick.rationale}</p>
                {pick.newsCatalyst && (
                  <p className="flex items-start gap-1 text-[10px] text-amber-200/90">
                    <Newspaper className="mt-0.5 h-3 w-3 shrink-0" />
                    <span>{pick.newsCatalyst}</span>
                  </p>
                )}
                {pick.technicalSetup && (
                  <p className="text-[10px] text-slate-400">
                    Tech: {pick.technicalSetup}
                  </p>
                )}
                {pick.riskNote && (
                  <p className="text-[10px] text-rose-300/80">
                    Risk: {pick.riskNote}
                  </p>
                )}
                <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onSelectCoinForTab(pick.symbol, "predict")}
                    className="min-h-[30px] rounded-lg border border-slate-800 bg-slate-900 text-[10px] font-medium text-sky-300 hover:bg-slate-800"
                  >
                    Predict
                  </button>
                  <button
                    type="button"
                    onClick={() => onSelectCoinForTab(pick.symbol, "assess")}
                    className="min-h-[30px] rounded-lg border border-emerald-500/30 bg-emerald-950/30 text-[10px] font-semibold text-emerald-300 hover:bg-emerald-950/50"
                  >
                    Assess
                  </button>
                </div>
              </div>
            ))}
          </div>

          {data.ai.avoid && data.ai.avoid.length > 0 && (
            <p className="text-[10px] text-slate-400">
              Avoid: {data.ai.avoid.join(", ")}
            </p>
          )}
          {data.ai.warnings && data.ai.warnings.length > 0 && (
            <p className="text-[10px] text-amber-200/80">
              {data.ai.warnings.join(" ")}
            </p>
          )}
          {data.aiProvider && (
            <p className="text-[10px] text-slate-500">
              Model: {data.aiProvider}
              {data.aiModelUsed &&
                data.aiModelUsed !== data.aiProvider &&
                ` · used: ${data.aiModelUsed}`}
            </p>
          )}
        </div>
      )}

      {/* AI unavailable notice */}
      {data && !data.ai && data.aiError && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-500/30 bg-amber-950/20 p-2.5 text-[11px] text-amber-200/90">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
          <span>{data.aiError}</span>
        </div>
      )}

      {/* News sentiment strip */}
      {data && data.newsHeadlines.length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 space-y-1">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-300">
              <Newspaper className="h-3.5 w-3.5 text-slate-400" />
              Live News ({data.newsStatus})
            </span>
            <span className="text-[10px] text-slate-500">
              {data.newsSentiment.bullishCount}B / {data.newsSentiment.bearishCount}S /{" "}
              {data.newsSentiment.neutralCount}N
            </span>
          </div>
          <ul className="space-y-0.5">
            {data.newsHeadlines.slice(0, 3).map((h) => (
              <li key={h.url} className="truncate text-[10px] text-slate-400">
                • {h.title}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Top Pick Card */}
      {data?.bestCoin && (
        <div className="rounded-2xl border border-emerald-500/40 bg-emerald-950/20 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-300">
              <Award className="h-4 w-4" />
              <span>Top High-Volume Setup</span>
            </div>
            <span className="rounded-lg bg-emerald-500/20 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
              Score {data.bestCoin.score}/100 · {data.bestCoin.suggestedAction}
            </span>
          </div>

          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-lg font-bold text-white">
                {data.bestCoin.symbol}/USDT
              </span>
              <span className="ml-2 text-sm font-semibold text-slate-200 tabular-nums">
                ${data.bestCoin.price.toLocaleString()}
              </span>
            </div>
            <span
              className={`text-xs font-semibold tabular-nums ${
                data.bestCoin.changePercent24h >= 0
                  ? "text-emerald-300"
                  : "text-rose-300"
              }`}
            >
              {data.bestCoin.changePercent24h >= 0 ? "+" : ""}
              {data.bestCoin.changePercent24h.toFixed(2)}%
            </span>
          </div>

          <p className="text-[11px] text-slate-300">
            24h Vol: <strong>{formatVol(data.bestCoin.quoteVolume24h)}</strong> ·{" "}
            {data.bestCoin.reason}
          </p>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => onSelectCoinForTab(data.bestCoin!.symbol, "predict")}
              className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-900 text-xs font-semibold text-slate-100 hover:bg-slate-800"
            >
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              <span>Predict {data.bestCoin.symbol}</span>
            </button>
            <button
              type="button"
              onClick={() => onSelectCoinForTab(data.bestCoin!.symbol, "assess")}
              className="flex min-h-[38px] items-center justify-center gap-1.5 rounded-xl bg-emerald-500 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Assess {data.bestCoin.symbol}</span>
            </button>
          </div>
        </div>
      )}

      {/* Ranked High-Volume Coins */}
      {data && (
        <div className="space-y-2">
          {data.coins.map((c, idx) => (
            <div
              key={c.pair}
              className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3 text-xs space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-bold text-slate-500">
                    #{idx + 1}
                  </span>
                  <span className="font-bold text-white">{c.symbol}/USDT</span>
                  <span className="text-slate-200 tabular-nums">
                    ${c.price.toLocaleString()}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      c.suggestedAction === "LONG"
                        ? "bg-emerald-500/15 text-emerald-300"
                        : c.suggestedAction === "SHORT"
                          ? "bg-rose-500/15 text-rose-300"
                          : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {c.suggestedAction} · {c.score}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Vol: {formatVol(c.quoteVolume24h)}</span>
                <span>{c.reason}</span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSelectCoinForTab(c.symbol, "market")}
                  className="min-h-[32px] rounded-lg border border-slate-800 bg-slate-950/60 text-[11px] font-medium text-slate-300 hover:bg-slate-800"
                >
                  Chart
                </button>
                <button
                  type="button"
                  onClick={() => onSelectCoinForTab(c.symbol, "predict")}
                  className="min-h-[32px] rounded-lg border border-slate-800 bg-slate-950/60 text-[11px] font-medium text-sky-300 hover:bg-slate-800"
                >
                  Predict
                </button>
                <button
                  type="button"
                  onClick={() => onSelectCoinForTab(c.symbol, "assess")}
                  className="min-h-[32px] rounded-lg border border-emerald-500/30 bg-emerald-950/30 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-950/50"
                >
                  Assess
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {!data && loading && (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6 text-center text-xs text-slate-400">
          Scanning top high-volume Binance coins...
        </div>
      )}
    </section>
  );
}
