"use client";

import { useMemo, useState } from "react";
import { CheckCircle2, Clock, RefreshCw, XCircle } from "lucide-react";
import type { CryptoSymbol, PredictionRecord } from "@/lib/schemas";

interface HistoryScreenProps {
  history: PredictionRecord[];
  enabledSymbols: CryptoSymbol[];
  nowMs: number;
  onCheckOutcomes: () => Promise<void>;
  checking: boolean;
}

export function HistoryScreen({
  history,
  enabledSymbols,
  nowMs,
  onCheckOutcomes,
  checking,
}: HistoryScreenProps) {
  const [symbolFilter, setSymbolFilter] = useState<"ALL" | CryptoSymbol>("ALL");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "pending" | "resolved"
  >("all");

  const filtered = useMemo(() => {
    return history.filter((rec) => {
      if (symbolFilter !== "ALL" && rec.symbol !== symbolFilter) return false;
      if (statusFilter === "pending" && rec.outcomeStatus !== "pending")
        return false;
      if (statusFilter === "resolved" && rec.outcomeStatus === "pending")
        return false;
      return true;
    });
  }, [history, symbolFilter, statusFilter]);

  const stats = useMemo(() => {
    const resolved = history.filter((r) => r.outcomeStatus !== "pending");
    const hits = resolved.filter((r) => r.outcomeStatus === "hit").length;
    const pending = history.length - resolved.length;
    return { total: history.length, resolved: resolved.length, hits, pending };
  }, [history]);

  return (
    <section aria-label="Prediction history" className="space-y-3">
      {/* Outcome Tracking Header */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Prediction History
            </h2>
            <p className="text-[11px] text-slate-400">
              Stored locally on this device with actual-outcome tracking
            </p>
          </div>
          <button
            type="button"
            onClick={onCheckOutcomes}
            disabled={checking || stats.pending === 0}
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 text-xs font-medium text-slate-100 hover:bg-slate-700 disabled:opacity-40"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
            <span>{checking ? "Checking..." : "Check Outcomes"}</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-xl bg-slate-950/60 p-2">
            <span className="block text-base font-bold text-white tabular-nums">
              {stats.total}
            </span>
            <span className="text-[10px] text-slate-400">Saved</span>
          </div>
          <div className="rounded-xl bg-slate-950/60 p-2">
            <span className="block text-base font-bold text-amber-300 tabular-nums">
              {stats.pending}
            </span>
            <span className="text-[10px] text-slate-400">Pending</span>
          </div>
          <div className="rounded-xl bg-slate-950/60 p-2">
            <span className="block text-base font-bold text-emerald-300 tabular-nums">
              {stats.resolved > 0
                ? `${Math.round((stats.hits / stats.resolved) * 100)}%`
                : "—"}
            </span>
            <span className="text-[10px] text-slate-400">
              Dir. Hit ({stats.hits}/{stats.resolved})
            </span>
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap rounded-xl border border-slate-800 bg-slate-900 p-0.5">
          {(["ALL", ...enabledSymbols] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setSymbolFilter(s)}
              aria-pressed={symbolFilter === s}
              className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-medium ${
                symbolFilter === s
                  ? "bg-emerald-500/20 text-emerald-300"
                  : "text-slate-400"
              }`}
            >
              {s}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-xl border border-slate-800 bg-slate-900 p-0.5">
          {(["all", "pending", "resolved"] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              aria-pressed={statusFilter === st}
              className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-medium capitalize ${
                statusFilter === st
                  ? "bg-sky-500/20 text-sky-300"
                  : "text-slate-400"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Records List / Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-8 text-center space-y-1">
          <Clock className="mx-auto h-6 w-6 text-slate-500" />
          <p className="text-xs font-medium text-slate-300">
            No predictions in history
          </p>
          <p className="text-[11px] text-slate-500">
            Run an experimental prediction on the Predict tab and save it to track
            actual outcomes here.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((rec) => {
            const isExpired = nowMs > 0 && rec.targetAt <= nowMs;
            return (
              <article
                key={rec.id}
                className="rounded-2xl border border-slate-800 bg-slate-900/80 p-3.5 space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white">
                      {rec.symbol} · {rec.horizon}
                    </span>
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                        rec.direction === "bullish"
                          ? "bg-emerald-500/15 text-emerald-300"
                          : rec.direction === "bearish"
                            ? "bg-rose-500/15 text-rose-300"
                            : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      {rec.direction}
                    </span>
                  </div>

                  {rec.outcomeStatus === "hit" ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                      <CheckCircle2 className="h-3 w-3" /> HIT
                    </span>
                  ) : rec.outcomeStatus === "miss" ? (
                    <span className="inline-flex items-center gap-1 rounded-md bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-300">
                      <XCircle className="h-3 w-3" /> MISS
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                      <Clock className="h-3 w-3" />{" "}
                      {isExpired ? "READY TO CHECK" : "PENDING"}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div>
                    <span className="block text-slate-400">Entry</span>
                    <span className="font-semibold text-slate-200 tabular-nums">
                      ${rec.entryPrice.toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-400">Predicted</span>
                    <span className="font-semibold text-slate-200 tabular-nums">
                      ${rec.predictedPrice.toLocaleString()} (
                      {rec.predictedChangePct >= 0 ? "+" : ""}
                      {rec.predictedChangePct.toFixed(2)}%)
                    </span>
                  </div>
                  <div>
                    <span className="block text-slate-400">Actual</span>
                    <span className="font-semibold text-slate-200 tabular-nums">
                      {rec.actualPrice
                        ? `$${rec.actualPrice.toLocaleString()} (${
                            (rec.actualChangePct ?? 0) >= 0 ? "+" : ""
                          }${(rec.actualChangePct ?? 0).toFixed(2)}%)`
                        : "—"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-[10px] text-slate-500">
                  <span>{rec.modelLabel}</span>
                  <span>Target: {new Date(rec.targetAt).toLocaleString()}</span>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
