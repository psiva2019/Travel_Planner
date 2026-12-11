"use client";

import { useState } from "react";
import { CheckCircle2, Trash2 } from "lucide-react";
import type {
  CryptoSymbol,
  Horizon,
  IntegrationStatus,
  MarketSource,
  RefreshInterval,
  UserSettings,
} from "@/lib/schemas";

interface SettingsScreenProps {
  settings: UserSettings;
  onUpdateSettings: (next: UserSettings) => void;
  historyCount: number;
  onClearHistory: () => void;
  integrationStatus: IntegrationStatus | null;
}

const HORIZONS: Horizon[] = ["1h", "4h", "24h", "7d"];
const REFRESH_OPTIONS: Array<{ id: RefreshInterval; label: string }> = [
  { id: "15s", label: "15 seconds" },
  { id: "30s", label: "30 seconds" },
  { id: "60s", label: "60 seconds" },
  { id: "5m", label: "5 minutes" },
  { id: "manual", label: "Manual only" },
];

export function SettingsScreen({
  settings,
  onUpdateSettings,
  historyCount,
  onClearHistory,
  integrationStatus,
}: SettingsScreenProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearedToast, setClearedToast] = useState(false);

  function handleClear() {
    onClearHistory();
    setConfirmClear(false);
    setClearedToast(true);
    setTimeout(() => setClearedToast(false), 3000);
  }

  return (
    <section aria-label="Settings and configuration" className="space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
        <h2 className="text-sm font-semibold text-white">Preferences</h2>

        {/* Preferred Cryptocurrency */}
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Preferred Cryptocurrency
          </label>
          <div className="grid grid-cols-2 gap-2">
            {(["BTC", "ETH"] as CryptoSymbol[]).map((coin) => (
              <button
                key={coin}
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, preferredSymbol: coin })
                }
                aria-pressed={settings.preferredSymbol === coin}
                className={`min-h-[42px] rounded-xl border text-xs font-semibold ${
                  settings.preferredSymbol === coin
                    ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                    : "border-slate-800 bg-slate-950/50 text-slate-300"
                }`}
              >
                {coin} / USD
              </button>
            ))}
          </div>
        </div>

        {/* Preferred Prediction Horizon */}
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Default Prediction Horizon
          </label>
          <div className="grid grid-cols-4 gap-2">
            {HORIZONS.map((h) => (
              <button
                key={h}
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, preferredHorizon: h })
                }
                aria-pressed={settings.preferredHorizon === h}
                className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                  settings.preferredHorizon === h
                    ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                    : "border-slate-800 bg-slate-950/50 text-slate-300"
                }`}
              >
                {h}
              </button>
            ))}
          </div>
        </div>

        {/* Refresh Interval */}
        <div>
          <label
            htmlFor="settings-refresh"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Market Refresh Interval
          </label>
          <select
            id="settings-refresh"
            value={settings.refreshInterval}
            onChange={(e) =>
              onUpdateSettings({
                ...settings,
                refreshInterval: e.target.value as RefreshInterval,
              })
            }
            className="w-full min-h-[42px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
          >
            {REFRESH_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Preferred Market Source */}
        <div>
          <label
            htmlFor="settings-source"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Default Market Data Source
          </label>
          <select
            id="settings-source"
            value={settings.marketSource}
            onChange={(e) =>
              onUpdateSettings({
                ...settings,
                marketSource: e.target.value as MarketSource,
              })
            }
            className="w-full min-h-[42px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
          >
            <option value="auto">Auto (Binance Public -&gt; CoinGecko)</option>
            <option value="binance">Binance Public</option>
            <option value="coingecko">CoinGecko</option>
          </select>
        </div>
      </div>

      {/* Local Data Management */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Local Storage</h2>
            <p className="text-[11px] text-slate-400">
              {historyCount} prediction record{historyCount === 1 ? "" : "s"}{" "}
              saved locally
            </p>
          </div>
        </div>

        {!confirmClear ? (
          <button
            type="button"
            onClick={() => setConfirmClear(true)}
            disabled={historyCount === 0}
            className="flex w-full min-h-[42px] items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/30 px-4 text-xs font-semibold text-rose-200 hover:bg-rose-950/50 disabled:opacity-40"
          >
            <Trash2 className="h-4 w-4" />
            <span>Clear Local Prediction History</span>
          </button>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setConfirmClear(false)}
              className="min-h-[42px] rounded-xl border border-slate-700 bg-slate-800 text-xs font-semibold text-slate-200"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleClear}
              className="min-h-[42px] rounded-xl bg-rose-500 text-xs font-semibold text-white"
            >
              Confirm Clear
            </button>
          </div>
        )}

        {clearedToast && (
          <p
            role="status"
            className="flex items-center gap-1.5 text-xs text-emerald-300"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>Local prediction history cleared.</span>
          </p>
        )}
      </div>

      {/* Integration Status Transparency */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5">
        <h2 className="text-sm font-semibold text-white">
          Integration &amp; Model Status
        </h2>
        <div className="space-y-1.5 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Live Market Feeds</span>
            <span className="text-emerald-300 font-medium">
              Binance Public / CoinGecko
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">ONNX Model Config</span>
            <span
              className={
                integrationStatus?.onnxModelConfigured
                  ? "text-emerald-300 font-medium"
                  : "text-amber-300 font-medium"
              }
            >
              {integrationStatus?.onnxModelConfigured
                ? "Configured"
                : "Not Configured (Baseline / Upload)"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">AI Assessment API</span>
            <span
              className={
                integrationStatus?.aiAssessmentConfigured
                  ? "text-emerald-300 font-medium"
                  : "text-amber-300 font-medium"
              }
            >
              {integrationStatus?.aiAssessmentConfigured
                ? `${integrationStatus.aiProvider} Ready`
                : "Not Configured (Rule-Based)"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Binance Spot Trading</span>
            <span
              className={
                integrationStatus?.binanceTradingConfigured
                  ? "text-emerald-300 font-medium"
                  : "text-slate-400 font-medium"
              }
            >
              {integrationStatus?.binanceTradingConfigured
                ? "Keys Configured"
                : "Not Configured"}
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
