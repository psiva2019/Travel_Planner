"use client";

import { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type {
  AssessmentResult,
  BinanceOrderPreviewResponse,
  BinanceOrderSubmitResponse,
  ChartInterval,
  CryptoSymbol,
  IntegrationStatus,
  MarketSource,
} from "@/lib/schemas";

interface AssessScreenProps {
  symbol: CryptoSymbol;
  onSymbolChange: (symbol: CryptoSymbol) => void;
  defaultSource: MarketSource;
  interval: ChartInterval;
  integrationStatus: IntegrationStatus | null;
}

const SOURCES: Array<{ id: MarketSource; label: string }> = [
  { id: "auto", label: "Auto (Binance -> CG)" },
  { id: "binance", label: "Binance Public" },
  { id: "coingecko", label: "CoinGecko" },
];

export function AssessScreen({
  symbol,
  onSymbolChange,
  defaultSource,
  interval,
  integrationStatus,
}: AssessScreenProps) {
  // Assessment state
  const [source, setSource] = useState<MarketSource>(defaultSource);
  const [assessLoading, setAssessLoading] = useState(false);
  const [assessError, setAssessError] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<AssessmentResult | null>(null);

  // Separate Binance Spot live trading flow state
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [orderType, setOrderType] = useState<"MARKET" | "LIMIT">("MARKET");
  const [quantity, setQuantity] = useState("0.001");
  const [limitPrice, setLimitPrice] = useState("");
  const [tradeLoading, setTradeLoading] = useState(false);
  const [tradeError, setTradeError] = useState<string | null>(null);
  const [preview, setPreview] = useState<BinanceOrderPreviewResponse | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [submittedOrder, setSubmittedOrder] =
    useState<BinanceOrderSubmitResponse | null>(null);

  const binanceConfigured = Boolean(integrationStatus?.binanceTradingConfigured);

  async function handleRunAssessment() {
    setAssessLoading(true);
    setAssessError(null);
    try {
      const res = await fetch("/api/assess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol, source, interval }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAssessError(json.error ?? `Assessment failed (HTTP ${res.status})`);
        setAssessment(null);
        return;
      }
      setAssessment(json as AssessmentResult);
    } catch (err) {
      setAssessError(
        err instanceof Error ? err.message : "Network error running assessment."
      );
      setAssessment(null);
    } finally {
      setAssessLoading(false);
    }
  }

  async function handlePreviewOrder(e: React.FormEvent) {
    e.preventDefault();
    setTradeError(null);
    setPreview(null);
    setSubmittedOrder(null);
    setConfirmed(false);

    const qtyNum = Number(quantity);
    const priceNum = orderType === "LIMIT" ? Number(limitPrice) : undefined;

    if (!Number.isFinite(qtyNum) || qtyNum <= 0) {
      setTradeError("Enter a valid positive quantity.");
      return;
    }
    if (orderType === "LIMIT" && (!priceNum || !Number.isFinite(priceNum) || priceNum <= 0)) {
      setTradeError("Enter a valid positive limit price.");
      return;
    }

    setTradeLoading(true);
    try {
      const res = await fetch("/api/binance/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "preview",
          symbol,
          side,
          type: orderType,
          quantity: qtyNum,
          price: priceNum,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setTradeError(json.error ?? `Preview failed (HTTP ${res.status})`);
        return;
      }
      setPreview(json as BinanceOrderPreviewResponse);
    } catch (err) {
      setTradeError(
        err instanceof Error ? err.message : "Network error previewing order."
      );
    } finally {
      setTradeLoading(false);
    }
  }

  async function handleConfirmSubmitOrder() {
    if (!preview || !confirmed) return;
    setTradeLoading(true);
    setTradeError(null);
    try {
      const res = await fetch("/api/binance/order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "submit",
          symbol,
          side: preview.side,
          type: preview.type,
          quantity: preview.quantity,
          price: preview.type === "LIMIT" ? preview.referencePrice : undefined,
          confirmed: true,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setTradeError(json.error ?? `Order submission failed (HTTP ${res.status})`);
        return;
      }
      setSubmittedOrder(json as BinanceOrderSubmitResponse);
      setPreview(null);
      setConfirmed(false);
    } catch (err) {
      setTradeError(
        err instanceof Error ? err.message : "Network error submitting order."
      );
    } finally {
      setTradeLoading(false);
    }
  }

  return (
    <section aria-label="AI entry assessment and live trading" className="space-y-4">
      {/* AI Entry Assessment Card */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-white">
              AI Entry Assessment
            </h2>
          </div>
          <span
            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
              integrationStatus?.aiAssessmentConfigured
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-amber-500/15 text-amber-300"
            }`}
          >
            {integrationStatus?.aiAssessmentConfigured
              ? `${integrationStatus.aiProvider} Configured`
              : "No AI Key (Rule-Based)"}
          </span>
        </div>

        {/* Asset + Market Source Selection */}
        <div className="grid grid-cols-2 gap-2">
          {(["BTC", "ETH"] as CryptoSymbol[]).map((coin) => (
            <button
              key={coin}
              type="button"
              onClick={() => onSymbolChange(coin)}
              aria-pressed={symbol === coin}
              className={`min-h-[38px] rounded-xl border text-xs font-semibold ${
                symbol === coin
                  ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-800 bg-slate-950/50 text-slate-300"
              }`}
            >
              {coin} / USD
            </button>
          ))}
        </div>

        <div>
          <label
            htmlFor="assess-source"
            className="block text-[11px] font-medium text-slate-400 mb-1"
          >
            Market Data Source
          </label>
          <select
            id="assess-source"
            value={source}
            onChange={(e) => setSource(e.target.value as MarketSource)}
            className="w-full min-h-[42px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
          >
            {SOURCES.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={handleRunAssessment}
          disabled={assessLoading}
          className="flex w-full min-h-[44px] items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 text-xs font-semibold text-slate-950 transition hover:bg-sky-400 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          <span>
            {assessLoading
              ? "Assessing Market Conditions..."
              : `Run Entry Assessment (${symbol})`}
          </span>
        </button>

        {assessError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
          >
            {assessError}
          </div>
        )}

        {assessment && (
          <div
            aria-live="polite"
            className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`rounded-lg px-2 py-0.5 text-[11px] font-semibold uppercase ${
                  assessment.stance === "favorable"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : assessment.stance === "unfavorable"
                      ? "bg-rose-500/15 text-rose-300"
                      : "bg-amber-500/15 text-amber-300"
                }`}
              >
                Stance: {assessment.stance}
              </span>
              <span className="text-[11px] font-medium text-slate-400">
                Risk: <strong className="text-slate-200 uppercase">{assessment.riskLevel}</strong>
              </span>
            </div>

            <p className="text-xs leading-relaxed text-slate-200">
              {assessment.summary}
            </p>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-lg bg-slate-900 p-2">
                <span className="block text-[10px] text-slate-400">
                  Reference Zone
                </span>
                <span className="font-semibold text-slate-100 tabular-nums">
                  ${assessment.entryZone.low.toLocaleString()} – $
                  {assessment.entryZone.high.toLocaleString()}
                </span>
              </div>
              <div className="rounded-lg bg-slate-900 p-2">
                <span className="block text-[10px] text-slate-400">
                  Invalidation Level
                </span>
                <span className="font-semibold text-rose-300 tabular-nums">
                  ${assessment.invalidationPrice.toLocaleString()}
                </span>
              </div>
            </div>

            <ul className="space-y-1 text-[11px] text-slate-300">
              {assessment.keyFactors.map((f, i) => (
                <li key={i} className="flex items-start gap-1.5">
                  <span className="text-sky-400">•</span>
                  <span>{f}</span>
                </li>
              ))}
            </ul>

            <div className="space-y-1 border-t border-slate-800 pt-2">
              {assessment.warnings.map((w, i) => (
                <p key={i} className="text-[11px] text-amber-300/90">
                  {w}
                </p>
              ))}
              <p className="text-[10px] text-slate-500">
                Source: {assessment.sourceUsed} · Mode: {assessment.mode}
                {assessment.modelName ? ` (${assessment.modelName})` : ""}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Separate Binance Spot Live Trading Flow */}
      <div className="rounded-2xl border border-rose-500/30 bg-slate-900/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-400" />
            <h2 className="text-sm font-semibold text-white">
              Binance Spot Trade (Separate Live Flow)
            </h2>
          </div>
          <span
            className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
              binanceConfigured
                ? "bg-emerald-500/15 text-emerald-300"
                : "bg-slate-800 text-slate-400"
            }`}
          >
            {binanceConfigured ? "API Ready" : "API Not Configured"}
          </span>
        </div>

        <p className="text-[11px] text-slate-400">
          Orders are never submitted from predictions or assessments. Live trading
          requires server Binance API keys, an order preview, and your explicit
          confirmation.
        </p>

        {!binanceConfigured && (
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
            <Lock className="h-4 w-4 shrink-0 text-slate-400" />
            <span>
              Set <code className="text-sky-300">BINANCE_API_KEY</code> and{" "}
              <code className="text-sky-300">BINANCE_API_SECRET</code> on the server
              to enable Binance Spot previews and live orders.
            </span>
          </div>
        )}

        <form onSubmit={handlePreviewOrder} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {(["BUY", "SELL"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => {
                  setSide(s);
                  setPreview(null);
                  setConfirmed(false);
                }}
                aria-pressed={side === s}
                className={`min-h-[38px] rounded-xl border text-xs font-semibold ${
                  side === s
                    ? s === "BUY"
                      ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                      : "border-rose-500/60 bg-rose-500/15 text-rose-300"
                    : "border-slate-800 bg-slate-950/50 text-slate-400"
                }`}
              >
                {s} {symbol}USDT
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="order-type"
                className="block text-[11px] text-slate-400 mb-1"
              >
                Order Type
              </label>
              <select
                id="order-type"
                value={orderType}
                onChange={(e) => {
                  setOrderType(e.target.value as "MARKET" | "LIMIT");
                  setPreview(null);
                  setConfirmed(false);
                }}
                className="w-full min-h-[40px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
              >
                <option value="MARKET">MARKET</option>
                <option value="LIMIT">LIMIT</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="order-qty"
                className="block text-[11px] text-slate-400 mb-1"
              >
                Quantity ({symbol})
              </label>
              <input
                id="order-qty"
                type="number"
                step="any"
                min="0"
                value={quantity}
                onChange={(e) => {
                  setQuantity(e.target.value);
                  setPreview(null);
                  setConfirmed(false);
                }}
                className="w-full min-h-[40px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100 tabular-nums"
              />
            </div>
          </div>

          {orderType === "LIMIT" && (
            <div>
              <label
                htmlFor="order-limit-price"
                className="block text-[11px] text-slate-400 mb-1"
              >
                Limit Price (USDT)
              </label>
              <input
                id="order-limit-price"
                type="number"
                step="any"
                min="0"
                placeholder="Enter limit price"
                value={limitPrice}
                onChange={(e) => {
                  setLimitPrice(e.target.value);
                  setPreview(null);
                  setConfirmed(false);
                }}
                className="w-full min-h-[40px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100 tabular-nums"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={tradeLoading || !binanceConfigured}
            className="flex w-full min-h-[42px] items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-4 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50"
          >
            {tradeLoading ? "Generating Preview..." : "Preview Binance Spot Order"}
          </button>
        </form>

        {tradeError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/40 bg-rose-950/40 p-3 text-xs text-rose-200"
          >
            {tradeError}
          </div>
        )}

        {/* Step 2: Order Preview & Explicit Confirmation */}
        {preview && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/20 p-3.5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              <span>Order Preview — Confirmation Required</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-xs">
              <div className="text-slate-400">Pair / Side:</div>
              <div className="text-right font-semibold text-slate-100">
                {preview.side} {preview.pair} ({preview.type})
              </div>
              <div className="text-slate-400">Quantity:</div>
              <div className="text-right font-semibold text-slate-100 tabular-nums">
                {preview.quantity} {symbol}
              </div>
              <div className="text-slate-400">Reference Price:</div>
              <div className="text-right font-semibold text-slate-100 tabular-nums">
                ${preview.referencePrice.toLocaleString()}
              </div>
              <div className="text-slate-400">Est. Notional:</div>
              <div className="text-right font-semibold text-slate-100 tabular-nums">
                ${preview.estimatedNotionalUsd.toLocaleString()}
              </div>
            </div>

            <p
              className={`text-[11px] ${
                preview.binanceTestPassed ? "text-emerald-300" : "text-amber-300"
              }`}
            >
              {preview.binanceTestNote}
            </p>

            <label className="flex items-start gap-2 rounded-lg bg-slate-950/60 p-2.5 text-[11px] text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-rose-500"
              />
              <span>
                I confirm I want to submit this live Binance Spot order and
                understand this app does not provide financial advice.
              </span>
            </label>

            <button
              type="button"
              onClick={handleConfirmSubmitOrder}
              disabled={!confirmed || tradeLoading}
              className="flex w-full min-h-[44px] items-center justify-center rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:opacity-40"
            >
              {tradeLoading ? "Submitting Order..." : "Confirm & Submit Live Order"}
            </button>
          </div>
        )}

        {submittedOrder && (
          <div
            role="status"
            className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 p-3 text-xs text-emerald-200 space-y-1"
          >
            <div className="flex items-center gap-1.5 font-semibold">
              <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              <span>Order Submitted ({submittedOrder.status})</span>
            </div>
            <p>
              Order ID: {String(submittedOrder.orderId)} · {submittedOrder.side}{" "}
              {submittedOrder.pair} · Executed: {submittedOrder.executedQty}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
