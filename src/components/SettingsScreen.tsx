"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { CheckCircle2, Info, KeyRound, LogOut, ShieldCheck, Trash2 } from "lucide-react";
import { safeReadJson } from "@/lib/http";
import {
  ALL_SUPPORTED_SYMBOLS,
  COIN_CATALOG,
  type CryptoSymbol,
  type Horizon,
  type IntegrationStatus,
  type MarketSource,
  type NewsRefreshInterval,
  type RefreshInterval,
  type UserSettings,
} from "@/lib/schemas";

interface SettingsScreenProps {
  settings: UserSettings;
  onUpdateSettings: (next: UserSettings) => void;
  historyCount: number;
  onClearHistory: () => void;
  integrationStatus: IntegrationStatus | null;
  onAuthOrKeysChanged?: () => void;
}

interface AuthSessionInfo {
  sub: string;
  email: string;
  name: string;
  picture?: string;
}

interface VaultSummary {
  aiProvider: "gemini" | "openai-compatible" | null;
  aiApiKeyMasked: string | null;
  aiBaseUrl: string | null;
  aiPredictModel: string | null;
  aiAssessModel: string | null;
  aiFallbackModels: string | null;
  geminiApiKeyMasked: string | null;
  geminiModel: string | null;
  geminiPredictModel: string | null;
  geminiAssessModel: string | null;
  binanceApiKeyMasked: string | null;
  binanceApiSecretMasked: string | null;
  updatedAt: number | null;
}

const OPENAI_ENDPOINT_PRESETS: Array<{ label: string; baseUrl: string; defaultModel: string }> = [
  { label: "DeepSeek", baseUrl: "https://api.deepseek.com/v1", defaultModel: "deepseek-chat" },
  { label: "OpenRouter", baseUrl: "https://openrouter.ai/api/v1", defaultModel: "deepseek/deepseek-chat-v3-0324:free" },
  { label: "Groq", baseUrl: "https://api.groq.com/openai/v1", defaultModel: "llama-3.3-70b-versatile" },
  { label: "Local Ollama", baseUrl: "http://localhost:11434/v1", defaultModel: "deepseek-r1:8b" },
];

const OPEN_SOURCE_MODEL_SUGGESTIONS = [
  "deepseek-chat",
  "deepseek/deepseek-chat-v3-0324:free",
  "qwen/qwen3-235b-a22b:free",
  "meta-llama/llama-3.3-70b-instruct:free",
  "amazon/ergo-1.0:free",
];

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: {
            client_id: string;
            callback: (resp: { credential: string }) => void;
          }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

const HORIZONS: Horizon[] = ["1h", "4h", "24h", "7d"];
const REFRESH_OPTIONS: Array<{ id: RefreshInterval; label: string }> = [
  { id: "15s", label: "15 seconds" },
  { id: "30s", label: "30 seconds" },
  { id: "60s", label: "60 seconds" },
  { id: "5m", label: "5 minutes" },
  { id: "manual", label: "Manual only" },
];

const NEWS_REFRESH_OPTIONS: Array<{ id: NewsRefreshInterval; label: string }> = [
  { id: "1m", label: "1 minute" },
  { id: "5m", label: "5 minutes" },
  { id: "15m", label: "15 minutes" },
  { id: "30m", label: "30 minutes" },
  { id: "manual", label: "Manual only" },
];

export function SettingsScreen({
  settings,
  onUpdateSettings,
  historyCount,
  onClearHistory,
  integrationStatus,
  onAuthOrKeysChanged,
}: SettingsScreenProps) {
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearedToast, setClearedToast] = useState(false);

  // Google Auth + Encrypted User Keys state
  const [googleConfigured, setGoogleConfigured] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [session, setSession] = useState<AuthSessionInfo | null>(null);
  const [vaultSummary, setVaultSummary] = useState<VaultSummary | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [keysSaving, setKeysSaving] = useState(false);
  const [keysToast, setKeysToast] = useState<string | null>(null);

  const [aiProviderInput, setAiProviderInput] = useState<"gemini" | "openai-compatible">("openai-compatible");
  const [aiKeyInput, setAiKeyInput] = useState("");
  const [aiBaseUrlInput, setAiBaseUrlInput] = useState("");
  const [aiPredictModelInput, setAiPredictModelInput] = useState("");
  const [aiAssessModelInput, setAiAssessModelInput] = useState("");
  const [aiFallbackModelsInput, setAiFallbackModelsInput] = useState("");
  const [geminiKeyInput, setGeminiKeyInput] = useState("");
  const [geminiPredictModelInput, setGeminiPredictModelInput] = useState("");
  const [geminiAssessModelInput, setGeminiAssessModelInput] = useState("");
  const [binanceKeyInput, setBinanceKeyInput] = useState("");
  const [binanceSecretInput, setBinanceSecretInput] = useState("");

  // Custom Binance coin validation state
  const [customCoinInput, setCustomCoinInput] = useState("");
  const [customCoinLoading, setCustomCoinLoading] = useState(false);
  const [customCoinError, setCustomCoinError] = useState<string | null>(null);
  const [customCoinSuccess, setCustomCoinSuccess] = useState<string | null>(null);

  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    fetch("/api/auth/google", { cache: "no-store" })
      .then((r) =>
        safeReadJson<{
          googleConfigured?: boolean;
          googleClientId?: string | null;
          session?: AuthSessionInfo | null;
          vaultSummary?: VaultSummary | null;
        }>(r)
      )
      .then((data) => {
        if (!data) return;
        setGoogleConfigured(Boolean(data.googleConfigured));
        setGoogleClientId(data.googleClientId ?? null);
        setSession(data.session ?? null);
        setVaultSummary(data.vaultSummary ?? null);
        if (data.vaultSummary?.aiProvider) {
          setAiProviderInput(data.vaultSummary.aiProvider);
        } else if (data.vaultSummary?.geminiApiKeyMasked && !data.vaultSummary?.aiApiKeyMasked) {
          setAiProviderInput("gemini");
        }
        if (data.vaultSummary?.aiBaseUrl) {
          setAiBaseUrlInput(data.vaultSummary.aiBaseUrl);
        }
        if (data.vaultSummary?.aiPredictModel) {
          setAiPredictModelInput(data.vaultSummary.aiPredictModel);
        }
        if (data.vaultSummary?.aiAssessModel) {
          setAiAssessModelInput(data.vaultSummary.aiAssessModel);
        }
        if (data.vaultSummary?.aiFallbackModels) {
          setAiFallbackModelsInput(data.vaultSummary.aiFallbackModels);
        }
        if (data.vaultSummary?.geminiPredictModel) {
          setGeminiPredictModelInput(data.vaultSummary.geminiPredictModel);
        }
        if (data.vaultSummary?.geminiAssessModel) {
          setGeminiAssessModelInput(data.vaultSummary.geminiAssessModel);
        }
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!googleClientId || session || !googleBtnRef.current) return;

    const initButton = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async ({ credential }) => {
          setAuthError(null);
          const res = await fetch("/api/auth/google", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ credential }),
          });
          const json = await safeReadJson<{
            session?: AuthSessionInfo;
            vaultSummary?: VaultSummary;
            error?: string;
          }>(res);
          if (!res.ok || !json?.session) {
            setAuthError(json?.error ?? "Google Sign-In failed.");
            return;
          }
          setSession(json.session);
          setVaultSummary(json.vaultSummary ?? null);
          onAuthOrKeysChanged?.();
        },
      });
      googleBtnRef.current.innerHTML = "";
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: "filled_black",
        size: "large",
        shape: "pill",
        width: 260,
      });
    };

    if (window.google?.accounts?.id) {
      initButton();
      return;
    }

    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.async = true;
    script.defer = true;
    script.onload = initButton;
    document.head.appendChild(script);
  }, [googleClientId, session, onAuthOrKeysChanged]);

  async function handleSignOut() {
    await fetch("/api/auth/google", { method: "DELETE" });
    setSession(null);
    setVaultSummary(null);
    onAuthOrKeysChanged?.();
  }

  async function handleSaveKeys(e: React.FormEvent) {
    e.preventDefault();
    setKeysSaving(true);
    setAuthError(null);
    setKeysToast(null);
    try {
      const payload: Record<string, string> = {
        aiProvider: aiProviderInput,
      };
      if (aiKeyInput.trim()) payload.aiApiKey = aiKeyInput.trim();
      if (aiBaseUrlInput.trim()) payload.aiBaseUrl = aiBaseUrlInput.trim();
      if (aiPredictModelInput.trim())
        payload.aiPredictModel = aiPredictModelInput.trim();
      if (aiAssessModelInput.trim())
        payload.aiAssessModel = aiAssessModelInput.trim();
      if (aiFallbackModelsInput.trim())
        payload.aiFallbackModels = aiFallbackModelsInput.trim();
      if (geminiKeyInput.trim()) payload.geminiApiKey = geminiKeyInput.trim();
      if (geminiPredictModelInput.trim())
        payload.geminiPredictModel = geminiPredictModelInput.trim();
      if (geminiAssessModelInput.trim())
        payload.geminiAssessModel = geminiAssessModelInput.trim();
      if (binanceKeyInput.trim()) payload.binanceApiKey = binanceKeyInput.trim();
      if (binanceSecretInput.trim())
        payload.binanceApiSecret = binanceSecretInput.trim();

      const res = await fetch("/api/user/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await safeReadJson<{
        vaultSummary?: VaultSummary;
        error?: string;
      }>(res);
      if (!res.ok || !json) {
        setAuthError(json?.error ?? `Failed to save keys (HTTP ${res.status})`);
        return;
      }
      setVaultSummary(json.vaultSummary ?? null);
      setAiKeyInput("");
      setGeminiKeyInput("");
      setBinanceKeyInput("");
      setBinanceSecretInput("");
      setKeysToast("Keys encrypted (AES-256-GCM) and saved.");
      onAuthOrKeysChanged?.();
    } finally {
      setKeysSaving(false);
    }
  }

  async function handleClearUserKeys() {
    setKeysSaving(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/user/keys", { method: "DELETE" });
      if (res.ok) {
        setVaultSummary(null);
        setAiKeyInput("");
        setAiBaseUrlInput("");
        setAiPredictModelInput("");
        setAiAssessModelInput("");
        setAiFallbackModelsInput("");
        setGeminiPredictModelInput("");
        setGeminiAssessModelInput("");
        setKeysToast("Encrypted user keys cleared.");
        onAuthOrKeysChanged?.();
      }
    } finally {
      setKeysSaving(false);
    }
  }

  function handleClear() {
    onClearHistory();
    setConfirmClear(false);
    setClearedToast(true);
    setTimeout(() => setClearedToast(false), 3000);
  }

  const enabledSymbols = settings.enabledSymbols ?? ["BTC", "ETH"];
  const allDisplayedCoins = Array.from(
    new Set([...ALL_SUPPORTED_SYMBOLS, ...enabledSymbols])
  );

  async function handleAddCustomCoin(e: React.FormEvent) {
    e.preventDefault();
    setCustomCoinError(null);
    setCustomCoinSuccess(null);
    const raw = customCoinInput.trim().toUpperCase().replace(/USDT$/, "");
    if (!raw) return;

    if (enabledSymbols.includes(raw)) {
      setCustomCoinSuccess(`${raw} is already enabled.`);
      setCustomCoinInput("");
      return;
    }

    setCustomCoinLoading(true);
    try {
      const res = await fetch(
        `/api/market/validate?symbol=${encodeURIComponent(raw)}`,
        { cache: "no-store" }
      );
      const json = await safeReadJson<{
        valid?: boolean;
        symbol?: string;
        spotAvailable?: boolean;
        futuresAvailable?: boolean;
        coinGeckoAvailable?: boolean;
        price?: number;
        error?: string;
      }>(res);
      if (!res.ok || !json?.valid || !json.symbol) {
        setCustomCoinError(
          json?.error ?? `${raw}USDT not found on Binance (HTTP ${res.status})`
        );
        return;
      }

      const markets = [
        json.spotAvailable ? "Spot" : null,
        json.futuresAvailable ? "Futures" : null,
        json.coinGeckoAvailable ? "CoinGecko" : null,
      ]
        .filter(Boolean)
        .join(" + ");

      onUpdateSettings({
        ...settings,
        enabledSymbols: [...enabledSymbols, json.symbol],
      });
      setCustomCoinInput("");
      setCustomCoinSuccess(
        `Added ${json.symbol} (${markets} · $${json.price?.toLocaleString()})`
      );
    } catch (err) {
      setCustomCoinError(
        err instanceof Error ? err.message : "Failed to validate symbol."
      );
    } finally {
      setCustomCoinLoading(false);
    }
  }

  function toggleEnabledSymbol(coin: CryptoSymbol) {
    const exists = enabledSymbols.includes(coin);
    if (exists && enabledSymbols.length <= 1) return; // keep at least 1 coin
    const nextEnabled = exists
      ? enabledSymbols.filter((c) => c !== coin)
      : [...enabledSymbols, coin];
    const nextPreferred = nextEnabled.includes(settings.preferredSymbol)
      ? settings.preferredSymbol
      : nextEnabled[0];
    onUpdateSettings({
      ...settings,
      enabledSymbols: nextEnabled,
      preferredSymbol: nextPreferred,
    });
  }

  return (
    <section aria-label="Settings and configuration" className="space-y-4">
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-4">
        <h2 className="text-sm font-semibold text-white">Preferences</h2>

        {/* Enabled Coins */}
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Enabled Coins ({enabledSymbols.length} active)
          </label>
          <div className="flex flex-wrap gap-1.5">
            {allDisplayedCoins.map((coin) => {
              const active = enabledSymbols.includes(coin);
              return (
                <button
                  key={coin}
                  type="button"
                  onClick={() => toggleEnabledSymbol(coin)}
                  aria-pressed={active}
                  title={COIN_CATALOG[coin]?.name ?? coin}
                  className={`min-h-[36px] rounded-xl border px-3 text-xs font-semibold transition ${
                    active
                      ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                      : "border-slate-800 bg-slate-950/50 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {coin}
                </button>
              );
            })}
          </div>
        </div>

        {/* Add Custom Binance Coin */}
        <form onSubmit={handleAddCustomCoin} className="space-y-1.5">
          <label
            htmlFor="custom-coin-input"
            className="block text-xs font-medium text-slate-300"
          >
            Add Custom Binance Coin
          </label>
          <div className="flex items-center gap-2">
            <input
              id="custom-coin-input"
              type="text"
              value={customCoinInput}
              onChange={(e) => {
                setCustomCoinInput(e.target.value.toUpperCase());
                setCustomCoinError(null);
              }}
              placeholder="e.g. SUI, PEPE, ARB"
              className="flex-1 min-h-[40px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs uppercase text-slate-100"
            />
            <button
              type="submit"
              disabled={customCoinLoading || !customCoinInput.trim()}
              className="min-h-[40px] rounded-xl bg-sky-500 px-3.5 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
            >
              {customCoinLoading ? "Checking..." : "Validate & Add"}
            </button>
          </div>
          {customCoinError && (
            <p role="alert" className="text-[11px] text-rose-300">
              {customCoinError}
            </p>
          )}
          {customCoinSuccess && (
            <p role="status" className="text-[11px] text-emerald-300">
              {customCoinSuccess}
            </p>
          )}
        </form>

        {/* Preferred Cryptocurrency */}
        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1.5">
            Preferred Cryptocurrency
          </label>
          <div className="flex flex-wrap gap-2">
            {enabledSymbols.map((coin) => (
              <button
                key={coin}
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, preferredSymbol: coin })
                }
                aria-pressed={settings.preferredSymbol === coin}
                className={`min-h-[40px] rounded-xl border px-3.5 text-xs font-semibold ${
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

        {/* Market News Refresh Interval */}
        <div>
          <label
            htmlFor="settings-news-refresh"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Market News Refresh Interval
          </label>
          <select
            id="settings-news-refresh"
            value={settings.newsRefreshInterval}
            onChange={(e) =>
              onUpdateSettings({
                ...settings,
                newsRefreshInterval: e.target.value as NewsRefreshInterval,
              })
            }
            className="w-full min-h-[42px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
          >
            {NEWS_REFRESH_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Order Allocation % */}
        <div>
          <label
            htmlFor="settings-allocation"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Futures / Order Allocation (% of Available Balance)
          </label>
          <div className="flex items-center gap-2">
            <div className="grid grid-cols-4 gap-1.5 flex-1">
              {[5, 10, 25, 50].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ ...settings, orderAllocationPct: pct })
                  }
                  aria-pressed={settings.orderAllocationPct === pct}
                  className={`min-h-[38px] rounded-xl border text-xs font-semibold ${
                    settings.orderAllocationPct === pct
                      ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                      : "border-slate-800 bg-slate-950/50 text-slate-300"
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
            <input
              id="settings-allocation"
              type="number"
              min={1}
              max={100}
              value={settings.orderAllocationPct ?? 10}
              onChange={(e) => {
                const val = Math.max(1, Math.min(100, Number(e.target.value) || 10));
                onUpdateSettings({ ...settings, orderAllocationPct: val });
              }}
              aria-label="Custom allocation percentage"
              className="w-16 min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-2 text-center text-xs text-slate-100 tabular-nums"
            />
          </div>
        </div>

        {/* Default Futures Leverage */}
        <div>
          <label
            htmlFor="settings-leverage"
            className="block text-xs font-medium text-slate-300 mb-1.5"
          >
            Default Futures Leverage (1x–125x)
          </label>
          <div className="flex items-center gap-2">
            <div className="grid grid-cols-5 gap-1.5 flex-1">
              {[1, 3, 5, 10, 20].map((lev) => (
                <button
                  key={lev}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({ ...settings, futuresLeverage: lev })
                  }
                  aria-pressed={settings.futuresLeverage === lev}
                  className={`min-h-[38px] rounded-xl border text-xs font-semibold ${
                    settings.futuresLeverage === lev
                      ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                      : "border-slate-800 bg-slate-950/50 text-slate-300"
                  }`}
                >
                  {lev}x
                </button>
              ))}
            </div>
            <input
              id="settings-leverage"
              type="number"
              min={1}
              max={125}
              value={settings.futuresLeverage ?? 5}
              onChange={(e) => {
                const val = Math.max(
                  1,
                  Math.min(125, Math.round(Number(e.target.value) || 5))
                );
                onUpdateSettings({ ...settings, futuresLeverage: val });
              }}
              aria-label="Custom futures leverage"
              className="w-16 min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-2 text-center text-xs text-slate-100 tabular-nums"
            />
          </div>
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

      {/* Google Sign-In & Per-User Encrypted Keys */}
      <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <KeyRound className="h-4 w-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-white">
              Account &amp; Encrypted API Keys
            </h2>
          </div>
          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
            <ShieldCheck className="h-3 w-3" /> AES-256-GCM
          </span>
        </div>

        {!session ? (
          googleConfigured ? (
            <div className="space-y-2">
              <p className="text-[11px] text-slate-400">
                Sign in with Google to store your own AI &amp; Binance keys in an
                encrypted <code className="text-sky-300">HttpOnly</code> cookie.
              </p>
              <div ref={googleBtnRef} className="min-h-[44px]" />
            </div>
          ) : (
            <p className="text-[11px] text-amber-300/90">
              Google Sign-In not configured on server. Set{" "}
              <code className="text-sky-300">NEXT_PUBLIC_GOOGLE_CLIENT_ID</code> and{" "}
              <code className="text-sky-300">APP_ENCRYPTION_SECRET</code> in env.
            </p>
          )
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-2.5">
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-white">
                  {session.name}
                </p>
                <p className="truncate text-[11px] text-slate-400">
                  {session.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 text-[11px] font-medium text-slate-200"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>

            <form onSubmit={handleSaveKeys} className="space-y-2.5">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  AI Provider
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setAiProviderInput("openai-compatible")}
                    aria-pressed={aiProviderInput === "openai-compatible"}
                    className={`min-h-[36px] rounded-xl border px-2.5 text-[11px] font-semibold transition ${
                      aiProviderInput === "openai-compatible"
                        ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                        : "border-slate-800 bg-slate-950 text-slate-400"
                    }`}
                  >
                    Open-Source / Numes
                  </button>
                  <button
                    type="button"
                    onClick={() => setAiProviderInput("gemini")}
                    aria-pressed={aiProviderInput === "gemini"}
                    className={`min-h-[36px] rounded-xl border px-2.5 text-[11px] font-semibold transition ${
                      aiProviderInput === "gemini"
                        ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                        : "border-slate-800 bg-slate-950 text-slate-400"
                    }`}
                  >
                    Google Gemini
                  </button>
                </div>
              </div>

              {aiProviderInput === "openai-compatible" ? (
                <>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      AI_BASE_URL (OpenAI-Compatible Endpoint)
                    </label>
                    <div className="flex flex-wrap gap-1 mb-1.5">
                      {OPENAI_ENDPOINT_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          onClick={() => {
                            setAiBaseUrlInput(preset.baseUrl);
                            if (!aiPredictModelInput.trim()) {
                              setAiPredictModelInput(preset.defaultModel);
                            }
                            if (!aiAssessModelInput.trim()) {
                              setAiAssessModelInput(preset.defaultModel);
                            }
                          }}
                          className={`rounded-lg border px-2 py-1 text-[10px] font-medium ${
                            aiBaseUrlInput === preset.baseUrl
                              ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                              : "border-slate-800 bg-slate-950 text-slate-400"
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                    <input
                      type="url"
                      placeholder="https://your-numes-or-openai-endpoint/v1"
                      value={aiBaseUrlInput}
                      onChange={(e) => setAiBaseUrlInput(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      AI_API_KEY{" "}
                      {vaultSummary?.aiApiKeyMasked && (
                        <span className="text-emerald-300">
                          ({vaultSummary.aiApiKeyMasked})
                        </span>
                      )}
                    </label>
                    <input
                      type="password"
                      placeholder="Enter Numes / DeepSeek / OpenRouter API key"
                      value={aiKeyInput}
                      onChange={(e) => setAiKeyInput(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Predict Model (Predict tab)
                    </label>
                    <div className="flex flex-wrap gap-1 mb-1.5">
                      {OPEN_SOURCE_MODEL_SUGGESTIONS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setAiPredictModelInput(m)}
                          className={`rounded-lg border px-2 py-1 text-[10px] font-medium ${
                            aiPredictModelInput === m
                              ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                              : "border-slate-800 bg-slate-950 text-slate-400"
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      placeholder="e.g. deepseek-chat or Numes model ID"
                      value={aiPredictModelInput}
                      onChange={(e) => setAiPredictModelInput(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Assess Model (Assess tab)
                    </label>
                    <div className="flex flex-wrap gap-1 mb-1.5">
                      {OPEN_SOURCE_MODEL_SUGGESTIONS.map((m) => (
                        <button
                          key={m}
                          type="button"
                          onClick={() => setAiAssessModelInput(m)}
                          className={`rounded-lg border px-2 py-1 text-[10px] font-medium ${
                            aiAssessModelInput === m
                              ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                              : "border-slate-800 bg-slate-950 text-slate-400"
                          }`}
                        >
                          {m}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      placeholder="e.g. deepseek-chat or Numes model ID"
                      value={aiAssessModelInput}
                      onChange={(e) => setAiAssessModelInput(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Fallback Models (comma-separated, used on 429/overload)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. deepseek/deepseek-chat-v3-0324:free, qwen/qwen3-235b-a22b:free"
                      value={aiFallbackModelsInput}
                      onChange={(e) => setAiFallbackModelsInput(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
                    />
                    <p className="mt-1 text-[10px] text-slate-500">
                      Free tiers often return 429 &quot;provider capacity exhausted&quot;.
                      The app retries with backoff, then tries these models in order.
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      GEMINI_API_KEY{" "}
                      {vaultSummary?.geminiApiKeyMasked && (
                        <span className="text-emerald-300">
                          ({vaultSummary.geminiApiKeyMasked})
                        </span>
                      )}
                    </label>
                    <input
                      type="password"
                      placeholder="Enter Gemini API key (leave blank to keep)"
                      value={geminiKeyInput}
                      onChange={(e) => setGeminiKeyInput(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Predict Model (Predict tab)
                    </label>
                    <div className="flex flex-wrap gap-1 mb-1.5">
                      {["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"].map(
                        (m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setGeminiPredictModelInput(m)}
                            className={`rounded-lg border px-2 py-1 text-[10px] font-medium ${
                              geminiPredictModelInput === m
                                ? "border-sky-500/60 bg-sky-500/15 text-sky-300"
                                : "border-slate-800 bg-slate-950 text-slate-400"
                            }`}
                          >
                            {m}
                          </button>
                        )
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder="e.g. gemini-3.5-flash-lite"
                      value={geminiPredictModelInput}
                      onChange={(e) => setGeminiPredictModelInput(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Assess Model (Assess tab)
                    </label>
                    <div className="flex flex-wrap gap-1 mb-1.5">
                      {["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite"].map(
                        (m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => setGeminiAssessModelInput(m)}
                            className={`rounded-lg border px-2 py-1 text-[10px] font-medium ${
                              geminiAssessModelInput === m
                                ? "border-emerald-500/60 bg-emerald-500/15 text-emerald-300"
                                : "border-slate-800 bg-slate-950 text-slate-400"
                            }`}
                          >
                            {m}
                          </button>
                        )
                      )}
                    </div>
                    <input
                      type="text"
                      placeholder="e.g. gemini-3.8-flash"
                      value={geminiAssessModelInput}
                      onChange={(e) => setGeminiAssessModelInput(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
                    />
                  </div>
                </>
              )}

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  BINANCE_API_KEY{" "}
                  {vaultSummary?.binanceApiKeyMasked && (
                    <span className="text-emerald-300">
                      ({vaultSummary.binanceApiKeyMasked})
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  placeholder="Enter Binance API key"
                  value={binanceKeyInput}
                  onChange={(e) => setBinanceKeyInput(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">
                  BINANCE_API_SECRET{" "}
                  {vaultSummary?.binanceApiSecretMasked && (
                    <span className="text-emerald-300">
                      ({vaultSummary.binanceApiSecretMasked})
                    </span>
                  )}
                </label>
                <input
                  type="password"
                  placeholder="Enter Binance API secret"
                  value={binanceSecretInput}
                  onChange={(e) => setBinanceSecretInput(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-800 bg-slate-950 px-3 text-xs text-slate-100"
                />
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="submit"
                  disabled={keysSaving}
                  className="min-h-[40px] rounded-xl bg-sky-500 text-xs font-semibold text-slate-950 hover:bg-sky-400 disabled:opacity-50"
                >
                  {keysSaving ? "Encrypting..." : "Save Encrypted Keys"}
                </button>
                <button
                  type="button"
                  onClick={handleClearUserKeys}
                  disabled={keysSaving}
                  className="min-h-[40px] rounded-xl border border-rose-500/40 bg-rose-950/30 text-xs font-semibold text-rose-200"
                >
                  Clear My Keys
                </button>
              </div>
            </form>
          </div>
        )}

        {authError && (
          <p role="alert" className="text-xs text-rose-300">
            {authError}
          </p>
        )}
        {keysToast && (
          <p role="status" className="text-xs text-emerald-300">
            {keysToast}
          </p>
        )}
      </div>

      {/* About & Developer Details Link */}
      <Link
        href="/about"
        className="flex min-h-[46px] items-center justify-between rounded-2xl border border-slate-800 bg-slate-900/80 px-4 text-xs font-semibold text-slate-100 hover:bg-slate-800"
      >
        <span className="flex items-center gap-2">
          <Info className="h-4 w-4 text-sky-400" />
          <span>About &amp; Developer Details</span>
        </span>
        <span className="text-slate-400">→</span>
      </Link>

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
            <span className="text-slate-400">AI Predict API</span>
            <span
              className={
                integrationStatus?.aiPredictProvider
                  ? "text-emerald-300 font-medium"
                  : "text-amber-300 font-medium"
              }
            >
              {integrationStatus?.aiPredictProvider
                ? `${integrationStatus.aiPredictProvider} Ready`
                : "Not Configured (Baseline Only)"}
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
                ? `${integrationStatus.aiAssessmentProvider} Ready`
                : "Not Configured (Rule-Based)"}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-400">Binance Trading (Futures / Spot)</span>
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
