"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Save,
  Sparkles,
} from "lucide-react";
import { computeExperimentalBaselinePrediction } from "@/lib/indicators";
import { safeReadJson } from "@/lib/http";
import type {
  CryptoSymbol,
  Horizon,
  IntegrationStatus,
  MarketDataResponse,
  PredictionRecord,
  ScannerContext,
} from "@/lib/schemas";

interface PredictScreenProps {
  symbol: CryptoSymbol;
  enabledSymbols: CryptoSymbol[];
  onSymbolChange: (symbol: CryptoSymbol) => void;
  horizon: Horizon;
  onHorizonChange: (horizon: Horizon) => void;
  marketData: MarketDataResponse | null;
  integrationStatus: IntegrationStatus | null;
  scannerContext?: ScannerContext | null;
  onSavePrediction: (record: PredictionRecord) => void;
}

const HORIZONS: Horizon[] = ["1h", "4h", "24h", "7d"];

export function PredictScreen({
  symbol,
  enabledSymbols,
  onSymbolChange,
  horizon,
  onHorizonChange,
  marketData,
  integrationStatus,
  scannerContext,
  onSavePrediction,
}: PredictScreenProps) {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PredictionRecord | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const aiPredictProvider = integrationStatus?.aiPredictProvider ?? null;
  const hasAiPredictor = Boolean(aiPredictProvider);

  function handleRunBaseline() {
    setError(null);
    setSavedId(null);

    if (!marketData || marketData.candles.length < 25) {
      setError(
        "Live market candles are required (at least 25 candles). Refresh Market data first."
      );
      return;
    }

    const baseline = computeExperimentalBaselinePrediction(
      symbol,
      horizon,
      marketData.candles
    );
    setResult(baseline);
  }

  async function handleRunAiPrediction() {
    setError(null);
    setSavedId(null);
    setRunning(true);
    try {
      const res = await fetch("/api/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol,
          horizon,
          scannerContext: scannerContext ?? undefined,
        }),
      });
      const json = await safeReadJson<PredictionRecord & { error?: string }>(res);
      if (!res.ok || !json) {
        setError(
          json?.error ??
            `${aiPredictProvider ?? "AI"} prediction failed (HTTP ${res.status})`
        );
        return;
      }
      setResult(json);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : `Network error running ${aiPredictProvider ?? "AI"} prediction.`
      );
    } finally {
      setRunning(false);
    }
  }

  function handleSave() {
    if (!result) return;
    onSavePrediction(result);
    setSavedId(result.id);
  }

  return (
    <section aria-label="Experimental price prediction" className="space-y-3">
      {/* Experimental warning banner */}
      <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 text-xs text-amber-200">
        <div className="flex items-start gap-2">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
          <div>
            <p className="font-semibold">Experimental Analysis Only</p>
            <p className="mt-0.5 text-amber-200/80">
              Predictions are experimental estimates, may be inaccurate, and do not
              constitute financial advice. Predictions never submit orders.
            </p>
          </div>
        </div>
      </div>

      {/* Controls card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Cryptocurrency
          </label>
          <div className="flex flex-wrap gap-2">
            {enabledSymbols.map((coin) => (
              <button
                key={coin}
                type="button"
                onClick={() => onSymbolChange(coin)}
                aria-pressed={symbol === coin}
                className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold transition ${
                  symbol === coin
                    ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-800 bg-slate-950/50 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {coin} / USD
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Forecast Horizon
          </label>
          <div className="grid grid-cols-4 gap-2">
            {HORIZONS.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() => onHorizonChange(h)}
                aria-pressed={horizon === h}
                className={`min-h-[40px] rounded-xl border text-xs font-semibold transition ${
                  horizon === h
                    ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                    : "border-slate-800 bg-slate-950/50 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {h}
              </button>
            ))}
          </div>
        </div>

        <button
          type="button"
          onClick={handleRunBaseline}
          disabled={running}
          className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          <span>Run Experimental Baseline ({symbol} · {horizon})</span>
        </button>

        {hasAiPredictor && (
          <button
            type="button"
            onClick={handleRunAiPrediction}
            disabled={running}
            className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 px-4 text-xs font-semibold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 text-sky-400" />
            <span>
              {running
                ? `Running ${aiPredictProvider}...`
                : `Run ${aiPredictProvider} Prediction (${symbol} · ${horizon})`}
            </span>
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
        >
          {error}
        </div>
      )}

      {/* Experimental Result View */}
      {result && (
        <div
          aria-live="polite"
          className="rounded-2xl border border-slate-800 bg-slate-900/90 p-4 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] uppercase tracking-wider text-slate-400">
                Experimental Result · {result.symbol} ({result.horizon})
              </span>
              <p className="mt-1 text-2xl font-bold text-white tabular-nums">
                ${result.predictedPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </p>
            </div>
            <span
              className={`rounded-xl px-2.5 py-1 text-xs font-semibold uppercase ${
                result.direction === "bullish"
                  ? "bg-emerald-500/15 text-emerald-300"
                  : result.direction === "bearish"
                    ? "bg-rose-500/15 text-rose-300"
                    : "bg-slate-700/60 text-slate-200"
              }`}
            >
              {result.direction}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2 text-xs">
            <div className="rounded-xl bg-slate-950/60 p-2.5">
              <span className="block text-[10px] text-slate-400">Entry Price</span>
              <span className="mt-0.5 block font-semibold text-slate-100 tabular-nums">
                ${result.entryPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
              </span>
            </div>
            <div className="rounded-xl bg-slate-950/60 p-2.5">
              <span className="block text-[10px] text-slate-400">Projected Δ</span>
              <span
                className={`mt-0.5 block font-semibold tabular-nums ${
                  result.predictedChangePct >= 0 ? "text-emerald-300" : "text-rose-300"
                }`}
              >
                {result.predictedChangePct >= 0 ? "+" : ""}
                {result.predictedChangePct.toFixed(2)}%
              </span>
            </div>
            <div className="rounded-xl bg-slate-950/60 p-2.5">
              <span className="block text-[10px] text-slate-400">Model Score</span>
              <span className="mt-0.5 block font-semibold text-slate-100 tabular-nums">
                {Math.round(result.confidence * 100)}%
              </span>
            </div>
          </div>

          <div className="text-[11px] text-slate-400 space-y-0.5">
            <p>Mode: {result.modelLabel}</p>
            <p>Target Time: {new Date(result.targetAt).toLocaleString()}</p>
          </div>

          <button
            type="button"
            onClick={handleSave}
            disabled={savedId === result.id}
            className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:border-emerald-500/40 disabled:bg-emerald-500/15 disabled:text-emerald-300"
          >
            {savedId === result.id ? (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>Saved to Local History</span>
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                <span>Save to Prediction History</span>
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
