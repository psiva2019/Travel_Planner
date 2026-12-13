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
import { safeReadJson } from "@/lib/http";
import type {
  AssessmentResult,
  BinanceMarketType,
  BinanceOrderPreviewResponse,
  BinanceOrderSubmitResponse,
  ChartInterval,
  CryptoSymbol,
  Horizon,
  IntegrationStatus,
  MarketSource,
  ScannerContext,
} from "@/lib/schemas";

interface AssessScreenProps {
  symbol: CryptoSymbol;
  enabledSymbols: CryptoSymbol[];
  onSymbolChange: (symbol: CryptoSymbol) => void;
  defaultSource: MarketSource;
  interval: ChartInterval;
  horizon: Horizon;
  orderAllocationPct: number;
  defaultLeverage: number;
  integrationStatus: IntegrationStatus | null;
  scannerContext?: ScannerContext | null;
}

const SOURCES: Array<{ id: MarketSource; label: string }> = [
  { id: "auto", label: "Auto (Binance -> CG)" },
  { id: "binance", label: "Binance Public" },
  { id: "coingecko", label: "CoinGecko" },
];

export function AssessScreen({
  symbol,
  enabledSymbols,
  onSymbolChange,
  defaultSource,
  interval,
  horizon,
  orderAllocationPct,
  defaultLeverage,
  integrationStatus,
  scannerContext,
}: AssessScreenProps) {
  // Assessment state
  const [source, setSource] = useState<MarketSource>(defaultSource);
  const [assessLoading, setAssessLoading] = useState(false);
  const [assessError, setAssessError] = useState<string | null>(null);
  const [assessment, setAssessment] = useState<AssessmentResult | null>(null);

  // Separate Binance Live Trading flow state
  const [marketType, setMarketType] = useState<BinanceMarketType>("FUTURES");
  const [leverage, setLeverage] = useState<number>(defaultLeverage ?? 5);
  const [side, setSide] = useState<"BUY" | "SELL">("BUY");
  const [orderType, setOrderType] = useState<"MARKET" | "LIMIT">("LIMIT");
  const [quantity, setQuantity] = useState("0.001");
  const [limitPrice, setLimitPrice] = useState("");
  const [stopLossPrice, setStopLossPrice] = useState("");
  const [takeProfitPrice, setTakeProfitPrice] = useState("");
  const [autoFillNote, setAutoFillNote] = useState<string | null>(null);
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
    setAutoFillNote(null);
    try {
      const res = await fetch("/api/assess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          symbol,
          source,
          interval,
          horizon,
          marketType,
          allocationPct: orderAllocationPct,
          leverage: marketType === "FUTURES" ? leverage : 1,
          scannerContext: scannerContext ?? undefined,
        }),
      });
      const json = await safeReadJson<AssessmentResult & { error?: string }>(res);
      if (!res.ok || !json) {
        setAssessError(
          json?.error ?? `Assessment failed (HTTP ${res.status || "network"})`
        );
        setAssessment(null);
        return;
      }
      const nextAssess = json;
      setAssessment(nextAssess);

      const plan = nextAssess.tradePlan;
      const nextSide: "BUY" | "SELL" = plan
        ? plan.side
        : nextAssess.stance === "unfavorable"
          ? "SELL"
          : "BUY";
      const nextLimitPrice = plan ? plan.limitEntryPrice : undefined;
      const nextSl = plan ? plan.stopLossPrice : undefined;
      const nextTp = plan ? plan.takeProfitPrice : undefined;

      setSide(nextSide);
      setOrderType("LIMIT");
      if (nextLimitPrice) setLimitPrice(String(nextLimitPrice));
      if (nextSl) setStopLossPrice(String(nextSl));
      if (nextTp) setTakeProfitPrice(String(nextTp));
      setPreview(null);
      setConfirmed(false);

      if (nextAssess.accountSizing) {
        if (
          nextAssess.accountSizing.available &&
          nextAssess.accountSizing.suggestedQty > 0
        ) {
          const nextQty = nextAssess.accountSizing.suggestedQty;
          setQuantity(String(nextQty));
          setAutoFillNote(
            `Auto-filled LIMIT ${nextSide} ${nextQty} ${symbol} @ $${nextLimitPrice?.toLocaleString() ?? "—"} (TP $${nextTp?.toLocaleString() ?? "—"} / SL $${nextSl?.toLocaleString() ?? "—"}). Generating preview...`
          );

          // Automatically generate order preview (never auto-submits live order)
          try {
            const prevRes = await fetch("/api/binance/order", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                mode: "preview",
                marketType,
                symbol,
                side: nextSide,
                type: "LIMIT",
                quantity: nextQty,
                price: nextLimitPrice,
                stopLossPrice: nextSl,
                takeProfitPrice: nextTp,
                leverage: marketType === "FUTURES" ? leverage : undefined,
              }),
            });
            const prevJson = await safeReadJson<
              BinanceOrderPreviewResponse & { error?: string }
            >(prevRes);
            if (prevRes.ok && prevJson) {
              setPreview(prevJson);
              setAutoFillNote(
                `Prepared LIMIT ${nextSide} ${nextQty} ${symbol} @ $${nextLimitPrice?.toLocaleString() ?? "—"} (${nextAssess.accountSizing.allocationPct}% of $${nextAssess.accountSizing.availableUsdt.toLocaleString()} USDT). Confirm below to take order.`
              );
            } else {
              setTradeError(
                prevJson?.error ?? `Auto-preview failed (HTTP ${prevRes.status})`
              );
            }
          } catch {
            setTradeError("Auto-preview failed; tap Preview manually.");
          }
        } else {
          setAutoFillNote(nextAssess.accountSizing.note);
        }
      }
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
    const slNum = stopLossPrice ? Number(stopLossPrice) : undefined;
    const tpNum = takeProfitPrice ? Number(takeProfitPrice) : undefined;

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
          marketType,
          symbol,
          side,
          type: orderType,
          quantity: qtyNum,
          price: priceNum,
          stopLossPrice: slNum && Number.isFinite(slNum) ? slNum : undefined,
          takeProfitPrice: tpNum && Number.isFinite(tpNum) ? tpNum : undefined,
          leverage: marketType === "FUTURES" ? leverage : undefined,
        }),
      });
      const json = await safeReadJson<
        BinanceOrderPreviewResponse & { error?: string }
      >(res);
      if (!res.ok || !json) {
        setTradeError(json?.error ?? `Preview failed (HTTP ${res.status})`);
        return;
      }
      setPreview(json);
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
          marketType: preview.marketType,
          symbol,
          side: preview.side,
          type: preview.type,
          quantity: preview.quantity,
          price: preview.type === "LIMIT" ? preview.referencePrice : undefined,
          stopLossPrice: preview.stopLossPrice,
          takeProfitPrice: preview.takeProfitPrice,
          leverage: preview.leverage,
          confirmed: true,
        }),
      });
      const json = await safeReadJson<
        BinanceOrderSubmitResponse & { error?: string }
      >(res);
      if (!res.ok || !json) {
        setTradeError(
          json?.error ?? `Order submission failed (HTTP ${res.status})`
        );
        return;
      }
      setSubmittedOrder(json);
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
              ? `${integrationStatus.aiAssessmentProvider} Configured`
              : "No AI Key (Rule-Based)"}
          </span>
        </div>

        {/* Asset + Market Source Selection */}
        <div className="flex flex-wrap gap-1.5">
          {enabledSymbols.map((coin) => (
            <button
              key={coin}
              type="button"
              onClick={() => onSymbolChange(coin)}
              aria-pressed={symbol === coin}
              className={`min-h-[38px] rounded-xl border px-3 text-xs font-semibold ${
                symbol === coin
                  ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                  : "border-slate-800 bg-slate-950/50 text-slate-300"
              }`}
            >
              {coin}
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

            {/* Market State & Chart Metrics */}
            {(assessment.marketState || assessment.chartMetrics) && (
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-2">
                {assessment.marketState && (
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">Market State</span>
                    <span className="font-semibold text-sky-300">
                      {assessment.marketState}
                    </span>
                  </div>
                )}
                {assessment.chartMetrics && (
                  <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                    <div className="rounded bg-slate-950/60 p-1.5">
                      <span className="block text-[10px] text-slate-400">24h Pos</span>
                      <span className="font-semibold text-slate-200 tabular-nums">
                        {assessment.chartMetrics.rangePosition24hPct}%
                      </span>
                    </div>
                    <div className="rounded bg-slate-950/60 p-1.5">
                      <span className="block text-[10px] text-slate-400">Momentum</span>
                      <span
                        className={`font-semibold tabular-nums ${
                          assessment.chartMetrics.candleMomentumPct >= 0
                            ? "text-emerald-300"
                            : "text-rose-300"
                        }`}
                      >
                        {assessment.chartMetrics.candleMomentumPct >= 0 ? "+" : ""}
                        {assessment.chartMetrics.candleMomentumPct}%
                      </span>
                    </div>
                    <div className="rounded bg-slate-950/60 p-1.5">
                      <span className="block text-[10px] text-slate-400">RSI / ATR</span>
                      <span className="font-semibold text-slate-200 tabular-nums">
                        {assessment.chartMetrics.rsi14 ?? "—"} /{" "}
                        {assessment.chartMetrics.volatilityAtrPct ?? "—"}%
                      </span>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Market News & Sentiment */}
            {(assessment.newsHeadlines || assessment.newsStatus || assessment.newsSentiment) && (
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-1.5">
                    <span className="font-medium text-slate-300">Market News</span>
                    {assessment.newsSentiment && (
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          assessment.newsSentiment.label === "bullish"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : assessment.newsSentiment.label === "bearish"
                              ? "bg-rose-500/15 text-rose-300"
                              : "bg-slate-800 text-slate-300"
                        }`}
                      >
                        {assessment.newsSentiment.label} ({assessment.newsSentiment.score >= 0 ? "+" : ""}
                        {assessment.newsSentiment.score})
                      </span>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-400">
                    {assessment.newsStatus}
                  </span>
                </div>
                {assessment.newsHeadlines && assessment.newsHeadlines.length > 0 && (
                  <ul className="space-y-1 text-[11px]">
                    {assessment.newsHeadlines.slice(0, 3).map((item, idx) => (
                      <li key={idx} className="truncate">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-sky-300 hover:underline"
                        >
                          [{item.source}] {item.title}
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {/* Prediction Details */}
            {assessment.predictionDetails && (
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 flex items-center justify-between text-[11px]">
                <div>
                  <span className="block text-[10px] text-slate-400">
                    Prediction ({assessment.predictionDetails.horizon})
                  </span>
                  <span className="font-semibold text-slate-100 tabular-nums">
                    ${assessment.predictionDetails.predictedPrice.toLocaleString()} (
                    {assessment.predictionDetails.predictedChangePct >= 0 ? "+" : ""}
                    {assessment.predictionDetails.predictedChangePct}%)
                  </span>
                </div>
                <span
                  className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    assessment.predictionDetails.direction === "bullish"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : assessment.predictionDetails.direction === "bearish"
                        ? "bg-rose-500/15 text-rose-300"
                        : "bg-slate-800 text-slate-300"
                  }`}
                >
                  {assessment.predictionDetails.direction} ·{" "}
                  {Math.round(assessment.predictionDetails.confidence * 100)}%
                </span>
              </div>
            )}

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

            {/* Limit Entry Plan (Support / Resistance / TP / SL) */}
            {assessment.tradePlan && (() => {
              const plan = assessment.tradePlan;
              const qtyForCalc =
                Number(quantity) > 0
                  ? Number(quantity)
                  : assessment.accountSizing?.suggestedQty ?? 0;
              const tpAmt =
                qtyForCalc > 0
                  ? Math.abs(plan.takeProfitPrice - plan.limitEntryPrice) * qtyForCalc
                  : null;
              const slAmt =
                qtyForCalc > 0
                  ? Math.abs(plan.limitEntryPrice - plan.stopLossPrice) * qtyForCalc
                  : null;

              return (
                <div className="rounded-lg border border-sky-500/30 bg-slate-900/80 p-2.5 space-y-2 text-[11px]">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-sky-300">
                      LIMIT {plan.side} Plan ({plan.riskRewardRatio}:1 R:R)
                    </span>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      S: ${plan.support.toLocaleString()} · R: $
                      {plan.resistance.toLocaleString()}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="rounded bg-slate-950/60 p-1.5">
                      <span className="block text-[10px] text-slate-400">Limit Entry</span>
                      <span className="block font-semibold text-white tabular-nums">
                        ${plan.limitEntryPrice.toLocaleString()}
                      </span>
                      {qtyForCalc > 0 && (
                        <span className="block text-[10px] text-slate-400 tabular-nums">
                          Qty {qtyForCalc}
                        </span>
                      )}
                    </div>
                    <div className="rounded bg-slate-950/60 p-1.5">
                      <span className="block text-[10px] text-slate-400">Take Profit</span>
                      <span className="block font-semibold text-emerald-300 tabular-nums">
                        ${plan.takeProfitPrice.toLocaleString()}
                      </span>
                      {tpAmt !== null && (
                        <span className="block text-[10px] font-medium text-emerald-400 tabular-nums">
                          +${tpAmt.toFixed(2)}
                        </span>
                      )}
                    </div>
                    <div className="rounded bg-slate-950/60 p-1.5">
                      <span className="block text-[10px] text-slate-400">Stop Loss</span>
                      <span className="block font-semibold text-rose-300 tabular-nums">
                        ${plan.stopLossPrice.toLocaleString()}
                      </span>
                      {slAmt !== null && (
                        <span className="block text-[10px] font-medium text-rose-400 tabular-nums">
                          -${slAmt.toFixed(2)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* Account Balance & Position Sizing */}
            {assessment.accountSizing && (
              <div className="rounded-lg border border-slate-800 bg-slate-900/70 p-2.5 text-[11px] space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-medium text-slate-300">
                    Binance {assessment.accountSizing.marketType} Balance
                  </span>
                  <span
                    className={`font-semibold tabular-nums ${
                      assessment.accountSizing.available
                        ? "text-emerald-300"
                        : "text-amber-300"
                    }`}
                  >
                    {assessment.accountSizing.available
                      ? `$${assessment.accountSizing.availableUsdt.toLocaleString()} USDT`
                      : "Unavailable"}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400">
                  {assessment.accountSizing.note}
                </p>
              </div>
            )}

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

      {/* Separate Binance Live Trading Flow */}
      <div className="rounded-2xl border border-rose-500/30 bg-slate-900/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-rose-400" />
            <h2 className="text-sm font-semibold text-white">
              Binance Trade (Separate Live Flow)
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
          Orders are never submitted from predictions or assessments. Assessment can
          auto-fill side &amp; {orderAllocationPct}% allocation; live orders still
          require preview and explicit confirmation.
        </p>

        {autoFillNote && (
          <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 px-3 py-2 text-[11px] text-sky-200">
            {autoFillNote}
          </div>
        )}

        {!binanceConfigured && (
          <div className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-3 text-xs text-slate-300">
            <Lock className="h-4 w-4 shrink-0 text-slate-400" />
            <span>
              Set <code className="text-sky-300">BINANCE_API_KEY</code> and{" "}
              <code className="text-sky-300">BINANCE_API_SECRET</code> on the server
              to enable Binance Futures/Spot previews and live orders.
            </span>
          </div>
        )}

        <form onSubmit={handlePreviewOrder} className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {(["FUTURES", "SPOT"] as const).map((mt) => (
              <button
                key={mt}
                type="button"
                onClick={() => {
                  setMarketType(mt);
                  setPreview(null);
                  setConfirmed(false);
                }}
                aria-pressed={marketType === mt}
                className={`min-h-[36px] rounded-xl border text-xs font-semibold ${
                  marketType === mt
                    ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                    : "border-slate-800 bg-slate-950/50 text-slate-400"
                }`}
              >
                {mt === "FUTURES" ? "USD-M Futures" : "Spot"}
              </button>
            ))}
          </div>

          {marketType === "FUTURES" && (
            <div>
              <label
                htmlFor="assess-leverage"
                className="block text-[11px] text-slate-400 mb-1"
              >
                Futures Leverage (default {defaultLeverage}x from Settings)
              </label>
              <div className="flex items-center gap-1.5">
                <div className="grid grid-cols-5 gap-1 flex-1">
                  {[1, 3, 5, 10, 20].map((lev) => (
                    <button
                      key={lev}
                      type="button"
                      onClick={() => {
                        setLeverage(lev);
                        setPreview(null);
                        setConfirmed(false);
                      }}
                      aria-pressed={leverage === lev}
                      className={`min-h-[34px] rounded-lg border text-[11px] font-semibold ${
                        leverage === lev
                          ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                          : "border-slate-800 bg-slate-950/50 text-slate-400"
                      }`}
                    >
                      {lev}x
                    </button>
                  ))}
                </div>
                <input
                  id="assess-leverage"
                  type="number"
                  min={1}
                  max={125}
                  value={leverage ?? 5}
                  onChange={(e) => {
                    const val = Math.max(
                      1,
                      Math.min(125, Math.round(Number(e.target.value) || 1))
                    );
                    setLeverage(val);
                    setPreview(null);
                    setConfirmed(false);
                  }}
                  aria-label="Custom leverage"
                  className="w-14 min-h-[34px] rounded-lg border border-slate-800 bg-slate-950 px-1.5 text-center text-xs text-slate-100 tabular-nums"
                />
              </div>
            </div>
          )}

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

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="order-tp-price"
                className="block text-[11px] text-slate-400 mb-1"
              >
                Take Profit (USDT)
              </label>
              <input
                id="order-tp-price"
                type="number"
                step="any"
                min="0"
                placeholder="Optional TP"
                value={takeProfitPrice}
                onChange={(e) => {
                  setTakeProfitPrice(e.target.value);
                  setPreview(null);
                  setConfirmed(false);
                }}
                className="w-full min-h-[40px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-emerald-300 tabular-nums"
              />
            </div>
            <div>
              <label
                htmlFor="order-sl-price"
                className="block text-[11px] text-slate-400 mb-1"
              >
                Stop Loss (USDT)
              </label>
              <input
                id="order-sl-price"
                type="number"
                step="any"
                min="0"
                placeholder="Optional SL"
                value={stopLossPrice}
                onChange={(e) => {
                  setStopLossPrice(e.target.value);
                  setPreview(null);
                  setConfirmed(false);
                }}
                className="w-full min-h-[40px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-rose-300 tabular-nums"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={tradeLoading || !binanceConfigured}
            className="flex w-full min-h-[42px] items-center justify-center rounded-xl border border-slate-700 bg-slate-800 px-4 text-xs font-semibold text-white transition hover:bg-slate-700 disabled:opacity-50"
          >
            {tradeLoading
              ? "Generating Preview..."
              : `Preview Binance ${marketType} Order`}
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
                {preview.marketType} · {preview.side} {preview.pair} ({preview.type})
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
              {preview.leverage && (
                <>
                  <div className="text-slate-400">Leverage / Margin:</div>
                  <div className="text-right font-semibold text-sky-300 tabular-nums">
                    {preview.leverage}x · $
                    {preview.estimatedMarginUsd?.toLocaleString() ?? "—"}
                  </div>
                </>
              )}
              {preview.takeProfitPrice && (
                <>
                  <div className="text-slate-400">Take Profit (TP):</div>
                  <div className="text-right font-semibold text-emerald-300 tabular-nums">
                    ${preview.takeProfitPrice.toLocaleString()} (+$
                    {(
                      Math.abs(preview.takeProfitPrice - preview.referencePrice) *
                      preview.quantity
                    ).toFixed(2)}
                    )
                  </div>
                </>
              )}
              {preview.stopLossPrice && (
                <>
                  <div className="text-slate-400">Stop Loss (SL):</div>
                  <div className="text-right font-semibold text-rose-300 tabular-nums">
                    ${preview.stopLossPrice.toLocaleString()} (-$
                    {(
                      Math.abs(preview.referencePrice - preview.stopLossPrice) *
                      preview.quantity
                    ).toFixed(2)}
                    )
                  </div>
                </>
              )}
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
                I confirm I want to submit this live Binance {preview.marketType} order
                and understand this app does not provide financial advice.
              </span>
            </label>

            <button
              type="button"
              onClick={handleConfirmSubmitOrder}
              disabled={!confirmed || tradeLoading}
              className="flex w-full min-h-[44px] items-center justify-center rounded-xl bg-rose-500 px-4 text-xs font-semibold text-white transition hover:bg-rose-400 disabled:opacity-40"
            >
              {tradeLoading ? "Submitting Order..." : "Confirm & Take Order"}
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
              {submittedOrder.pair} ({submittedOrder.type}) · Executed:{" "}
              {submittedOrder.executedQty}
            </p>
            {submittedOrder.bracketOrders &&
              submittedOrder.bracketOrders.map((b, idx) => (
                <p key={idx} className="text-[11px]">
                  {b.role === "TAKE_PROFIT" ? "TP" : "SL"} @ $
                  {b.triggerPrice.toLocaleString()}: {b.status}
                  {b.orderId ? ` (ID ${String(b.orderId)})` : ""}
                  {b.error ? ` — ${b.error}` : ""}
                </p>
              ))}
          </div>
        )}
      </div>
    </section>
  );
}
