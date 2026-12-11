"use client";

import { useState } from "react";
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Cpu,
  Save,
  Sparkles,
  Upload,
} from "lucide-react";
import { computeExperimentalBaselinePrediction } from "@/lib/indicators";
import { runOnnxPrediction } from "@/lib/onnx-predictor";
import type {
  CryptoSymbol,
  Horizon,
  IntegrationStatus,
  MarketDataResponse,
  PredictionRecord,
} from "@/lib/schemas";

interface PredictScreenProps {
  symbol: CryptoSymbol;
  onSymbolChange: (symbol: CryptoSymbol) => void;
  horizon: Horizon;
  onHorizonChange: (horizon: Horizon) => void;
  marketData: MarketDataResponse | null;
  integrationStatus: IntegrationStatus | null;
  onSavePrediction: (record: PredictionRecord) => void;
}

const HORIZONS: Horizon[] = ["1h", "4h", "24h", "7d"];

export function PredictScreen({
  symbol,
  onSymbolChange,
  horizon,
  onHorizonChange,
  marketData,
  integrationStatus,
  onSavePrediction,
}: PredictScreenProps) {
  const [localOnnxBuffer, setLocalOnnxBuffer] = useState<ArrayBuffer | null>(null);
  const [localOnnxName, setLocalOnnxName] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<PredictionRecord | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const hasOnnxModel = Boolean(
    localOnnxBuffer || integrationStatus?.onnxModelConfigured
  );

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      setLocalOnnxBuffer(buf);
      setLocalOnnxName(file.name);
      setError(null);
    } catch {
      setError("Failed to read selected .onnx file.");
    }
  }

  async function handleRunPrediction() {
    setError(null);
    setSavedId(null);

    if (!marketData || marketData.candles.length < 25) {
      setError(
        "Live market candles are required (at least 25 candles). Refresh Market data first."
      );
      return;
    }

    setRunning(true);
    try {
      if (hasOnnxModel) {
        const res = await runOnnxPrediction({
          symbol,
          horizon,
          candles: marketData.candles,
          modelUrl: integrationStatus?.onnxModelPath,
          modelBuffer: localOnnxBuffer,
          modelLabel: localOnnxName
            ? `ONNX Web (${localOnnxName})`
            : "ONNX Runtime Web Model",
        });

        if (res.ok) {
          setResult(res.prediction);
          return;
        }
        setError(res.message);
        return;
      }

      const baseline = computeExperimentalBaselinePrediction(
        symbol,
        horizon,
        marketData.candles
      );
      setResult(baseline);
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
          <div className="grid grid-cols-2 gap-2">
            {(["BTC", "ETH"] as CryptoSymbol[]).map((coin) => (
              <button
                key={coin}
                type="button"
                onClick={() => onSymbolChange(coin)}
                aria-pressed={symbol === coin}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold transition ${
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

        {/* ONNX Model Configuration Status */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-200">
              <Cpu className="h-4 w-4 text-sky-400" />
              <span>ONNX Runtime Web</span>
            </div>
            <span
              className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                hasOnnxModel
                  ? "bg-emerald-500/15 text-emerald-300"
                  : "bg-amber-500/15 text-amber-300"
              }`}
            >
              {hasOnnxModel ? "Model Ready" : "Model Not Configured"}
            </span>
          </div>

          <p className="text-[11px] text-slate-400">
            {localOnnxName
              ? `Loaded local model: ${localOnnxName}`
              : integrationStatus?.onnxModelPath
                ? `Configured model: ${integrationStatus.onnxModelPath}`
                : "No .onnx model configured on server. You can upload a local .onnx model or run the experimental statistical baseline."}
          </p>

          <label className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 text-[11px] font-medium text-slate-200 hover:bg-slate-800">
            <Upload className="h-3.5 w-3.5" />
            <span>{localOnnxName ? "Replace .onnx file" : "Load local .onnx model"}</span>
            <input
              type="file"
              accept=".onnx"
              onChange={handleFileSelect}
              className="sr-only"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={handleRunPrediction}
          disabled={running}
          className="flex w-full min-h-[46px] items-center justify-center gap-2 rounded-xl bg-emerald-500 px-4 text-sm font-semibold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
        >
          {hasOnnxModel ? (
            <Brain className="h-4 w-4" />
          ) : (
            <Sparkles className="h-4 w-4" />
          )}
          <span>
            {running
              ? "Running Inference..."
              : hasOnnxModel
                ? `Run ONNX Prediction (${symbol} · ${horizon})`
                : `Run Experimental Baseline (${symbol} · ${horizon})`}
          </span>
        </button>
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
