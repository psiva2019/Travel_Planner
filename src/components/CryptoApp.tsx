"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Info } from "lucide-react";
import { safeReadJson } from "@/lib/http";
import {
  REFRESH_INTERVAL_MS,
  type ChartInterval,
  type CryptoSymbol,
  type Horizon,
  type IntegrationStatus,
  type MarketDataResponse,
  type PredictionRecord,
  type ScannerContext,
  type TabId,
  type UserSettings,
} from "@/lib/schemas";
import {
  addPredictionToHistory,
  clearHistory,
  DEFAULT_SETTINGS,
  loadHistory,
  loadSettings,
  resolveHistoryOutcomes,
  saveSettings,
} from "@/lib/storage";
import { AssessScreen } from "./AssessScreen";
import { AuthGate, type AuthSessionUser } from "./AuthGate";
import { BottomNav } from "./BottomNav";
import { HistoryScreen } from "./HistoryScreen";
import { MarketScreen } from "./MarketScreen";
import { OrdersScreen } from "./OrdersScreen";
import { PredictScreen } from "./PredictScreen";
import { ScanScreen } from "./ScanScreen";
import { SettingsScreen } from "./SettingsScreen";
import { TechnicalScreen } from "./TechnicalScreen";

export function CryptoApp() {
  const [activeTab, setActiveTab] = useState<TabId>("market");
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [symbol, setSymbol] = useState<CryptoSymbol>("BTC");
  const [horizon, setHorizon] = useState<Horizon>("4h");
  const [chartInterval, setChartInterval] = useState<ChartInterval>("1h");
  const [hydrated, setHydrated] = useState(false);

  const [marketData, setMarketData] = useState<MarketDataResponse | null>(null);
  const [marketLoading, setMarketLoading] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(0);

  const [history, setHistory] = useState<PredictionRecord[]>([]);
  const [checkingOutcomes, setCheckingOutcomes] = useState(false);
  const [integrationStatus, setIntegrationStatus] =
    useState<IntegrationStatus | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authSession, setAuthSession] = useState<AuthSessionUser | null>(null);
  const [googleClientId, setGoogleClientId] = useState<string | null>(null);
  const [scannerContext, setScannerContext] = useState<ScannerContext | null>(null);

  const refreshAuthAndStatus = useCallback(() => {
    fetch("/api/auth/google", { cache: "no-store" })
      .then((r) =>
        safeReadJson<{
          googleClientId?: string | null;
          session?: AuthSessionUser | null;
        }>(r)
      )
      .then((data) => {
        if (data) {
          setGoogleClientId(data.googleClientId ?? null);
          setAuthSession(data.session ?? null);
        }
      })
      .catch(() => undefined)
      .finally(() => setAuthChecked(true));

    fetch("/api/status", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: IntegrationStatus | null) => {
        if (data) setIntegrationStatus(data);
      })
      .catch(() => undefined);
  }, []);

  // Hydrate settings & history from localStorage once on mount
  useEffect(() => {
    setNowMs(Date.now());
    const saved = loadSettings();
    setSettings(saved);
    setSymbol(saved.preferredSymbol);
    setHorizon(saved.preferredHorizon);
    setHistory(loadHistory());
    setHydrated(true);
    refreshAuthAndStatus();
  }, [refreshAuthAndStatus]);

  const fetchMarket = useCallback(
    async (
      targetSymbol: CryptoSymbol,
      source = settings.marketSource,
      tf = chartInterval
    ) => {
      setMarketLoading(true);
      setMarketError(null);
      try {
        const params = new URLSearchParams({
          symbol: targetSymbol,
          source,
          interval: tf,
        });
        const res = await fetch(`/api/market?${params.toString()}`, {
          cache: "no-store",
        });
        const json = await safeReadJson<MarketDataResponse & { error?: string }>(
          res
        );
        if (!res.ok || !json) {
          setMarketError(json?.error ?? `Market API failed (HTTP ${res.status})`);
          return;
        }
        const data = json;
        setMarketData(data);
        setNowMs(Date.now());

        // Resolve any expired predictions for this symbol automatically
        setHistory((prev) => {
          const { updated } = resolveHistoryOutcomes(prev, {
            [targetSymbol]: data.ticker.price,
          });
          return updated;
        });
      } catch (err) {
        setMarketError(
          err instanceof Error
            ? err.message
            : "Network error fetching live market data."
        );
      } finally {
        setMarketLoading(false);
      }
    },
    [settings.marketSource, chartInterval]
  );

  // Fetch market data when authenticated & hydrated or symbol/source/interval changes
  useEffect(() => {
    if (!hydrated || !authSession) return;
    fetchMarket(symbol, settings.marketSource, chartInterval);
  }, [hydrated, authSession, symbol, settings.marketSource, chartInterval, fetchMarket]);

  // Auto-refresh timer
  useEffect(() => {
    if (!hydrated || !authSession) return;
    const ms = REFRESH_INTERVAL_MS[settings.refreshInterval];
    if (!ms) return;
    const timer = setInterval(() => {
      fetchMarket(symbol, settings.marketSource, chartInterval);
    }, ms);
    return () => clearInterval(timer);
  }, [hydrated, authSession, settings.refreshInterval, settings.marketSource, symbol, chartInterval, fetchMarket]);

  // Periodic clock tick for stale-data check
  useEffect(() => {
    const tick = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(tick);
  }, []);

  const isStale = useMemo(() => {
    if (!marketData?.ticker || nowMs === 0) return false;
    const refreshMs = REFRESH_INTERVAL_MS[settings.refreshInterval] ?? 60_000;
    const staleThreshold = Math.max(refreshMs * 2, 120_000);
    return nowMs - marketData.ticker.updatedAt > staleThreshold;
  }, [marketData, settings.refreshInterval, nowMs]);

  const pendingCount = useMemo(
    () => history.filter((r) => r.outcomeStatus === "pending").length,
    [history]
  );

  function handleSavePrediction(record: PredictionRecord) {
    const updated = addPredictionToHistory(record);
    setHistory(updated);
  }

  function handleUpdateSettings(next: UserSettings) {
    const saved = saveSettings(next);
    setSettings(saved);
    setSymbol(saved.preferredSymbol);
    setHorizon(saved.preferredHorizon);
  }

  function handleClearHistory() {
    clearHistory();
    setHistory([]);
  }

  function handleSelectCoinFromScan(coin: CryptoSymbol, tab: TabId) {
    const currentEnabled = settings.enabledSymbols ?? ["BTC", "ETH"];
    if (!currentEnabled.includes(coin)) {
      const next = saveSettings({
        ...settings,
        enabledSymbols: [...currentEnabled, coin],
      });
      setSettings(next);
    }
    setSymbol(coin);
    setActiveTab(tab);
  }

  async function handleCheckOutcomes() {
    setCheckingOutcomes(true);
    try {
      const symbolsNeeded = Array.from(
        new Set(
          history
            .filter((r) => r.outcomeStatus === "pending" && r.targetAt <= Date.now())
            .map((r) => r.symbol)
        )
      );
      if (symbolsNeeded.length === 0) return;

      const prices: Partial<Record<CryptoSymbol, number>> = {};
      await Promise.all(
        symbolsNeeded.map(async (sym) => {
          const res = await fetch(
            `/api/market?symbol=${sym}&source=${settings.marketSource}&interval=1h`,
            { cache: "no-store" }
          );
          if (res.ok) {
            const data = (await res.json()) as MarketDataResponse;
            prices[sym] = data.ticker.price;
          }
        })
      );

      setHistory((prev) => resolveHistoryOutcomes(prev, prices).updated);
    } finally {
      setCheckingOutcomes(false);
    }
  }

  if (!authChecked) {
    return (
      <div className="min-h-dvh bg-[#090d16] text-slate-300 flex items-center justify-center text-xs">
        Checking session...
      </div>
    );
  }

  if (!authSession) {
    return (
      <AuthGate
        googleClientId={googleClientId}
        onAuthenticated={(user) => {
          setAuthSession(user);
          refreshAuthAndStatus();
        }}
      />
    );
  }

  return (
    <div className="min-h-dvh bg-[#090d16] text-slate-100">
      {/* Compact Sticky App Header */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090d16]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/icons/icon.svg"
              alt="Crypto AI Predictor"
              className="h-8 w-8 rounded-lg border border-slate-800"
            />
            <div>
              <h1 className="text-base font-bold tracking-tight text-white">
                Crypto AI Predictor
              </h1>
              <p className="text-[11px] text-slate-400">
                {symbol}/USD · {authSession.name}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span
              className={`rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${
                marketError
                  ? "bg-rose-500/15 text-rose-300"
                  : isStale
                    ? "bg-amber-500/15 text-amber-300"
                    : marketData
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-slate-800 text-slate-400"
              }`}
            >
              {marketError
                ? "Feed Error"
                : isStale
                  ? "Stale"
                  : marketData
                    ? "Live"
                    : "Connecting"}
            </span>
            <Link
              href="/about"
              aria-label="About and Developer Details"
              className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
            >
              <Info className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-lg px-4 pt-3 pb-24">
        {activeTab === "market" && (
          <MarketScreen
            symbol={symbol}
            enabledSymbols={settings.enabledSymbols ?? ["BTC", "ETH"]}
            onSymbolChange={setSymbol}
            interval={chartInterval}
            onIntervalChange={setChartInterval}
            marketData={marketData}
            loading={marketLoading}
            error={marketError}
            isStale={isStale}
            newsRefreshInterval={settings.newsRefreshInterval}
            binanceTradingConfigured={
              integrationStatus?.binanceTradingConfigured ?? false
            }
            onRefresh={() => fetchMarket(symbol, settings.marketSource, chartInterval)}
          />
        )}

        {activeTab === "scan" && (
          <ScanScreen
            enabledSymbols={settings.enabledSymbols ?? ["BTC", "ETH"]}
            onSelectCoinForTab={handleSelectCoinFromScan}
            onScanComplete={setScannerContext}
          />
        )}

        {activeTab === "predict" && (
          <PredictScreen
            symbol={symbol}
            enabledSymbols={settings.enabledSymbols ?? ["BTC", "ETH"]}
            onSymbolChange={setSymbol}
            horizon={horizon}
            onHorizonChange={setHorizon}
            marketData={marketData}
            integrationStatus={integrationStatus}
            scannerContext={scannerContext}
            onSavePrediction={handleSavePrediction}
          />
        )}

        {activeTab === "technical" && (
          <TechnicalScreen
            symbol={symbol}
            enabledSymbols={settings.enabledSymbols ?? ["BTC", "ETH"]}
            onSymbolChange={setSymbol}
            interval={chartInterval}
            onIntervalChange={setChartInterval}
            marketData={marketData}
            loading={marketLoading}
            error={marketError}
            isStale={isStale}
            onRefresh={() => fetchMarket(symbol, settings.marketSource, chartInterval)}
          />
        )}

        {activeTab === "assess" && (
          <AssessScreen
            symbol={symbol}
            enabledSymbols={settings.enabledSymbols ?? ["BTC", "ETH"]}
            onSymbolChange={setSymbol}
            defaultSource={settings.marketSource}
            interval={chartInterval}
            horizon={horizon}
            orderAllocationPct={settings.orderAllocationPct}
            defaultLeverage={settings.futuresLeverage}
            integrationStatus={integrationStatus}
            scannerContext={scannerContext}
          />
        )}

        {activeTab === "orders" && (
          <OrdersScreen
            enabledSymbols={settings.enabledSymbols ?? ["BTC", "ETH"]}
          />
        )}

        {activeTab === "history" && (
          <HistoryScreen
            history={history}
            enabledSymbols={settings.enabledSymbols ?? ["BTC", "ETH"]}
            nowMs={nowMs}
            onCheckOutcomes={handleCheckOutcomes}
            checking={checkingOutcomes}
          />
        )}

        {activeTab === "settings" && (
          <SettingsScreen
            settings={settings}
            onUpdateSettings={handleUpdateSettings}
            historyCount={history.length}
            onClearHistory={handleClearHistory}
            integrationStatus={integrationStatus}
            onAuthOrKeysChanged={refreshAuthAndStatus}
          />
        )}
      </main>

      <BottomNav
        activeTab={activeTab}
        onSelect={setActiveTab}
        pendingCount={pendingCount}
      />
    </div>
  );
}
