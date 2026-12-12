import { z } from "zod";
import {
  PredictionRecordSchema,
  UserSettingsSchema,
  type CryptoSymbol,
  type Direction,
  type PredictionRecord,
  type UserSettings,
} from "./schemas";

export const SETTINGS_STORAGE_KEY = "crypto_ai_predictor_settings_v1";
export const HISTORY_STORAGE_KEY = "crypto_ai_predictor_history_v1";

export const DEFAULT_SETTINGS: UserSettings = {
  preferredSymbol: "BTC",
  enabledSymbols: ["BTC", "ETH"],
  preferredHorizon: "4h",
  refreshInterval: "30s",
  newsRefreshInterval: "5m",
  marketSource: "auto",
  orderAllocationPct: 10,
  futuresLeverage: 5,
};

const HistoryArraySchema = z.array(PredictionRecordSchema);

export function loadSettings(): UserSettings {
  if (typeof window === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = UserSettingsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: UserSettings): UserSettings {
  const validated = UserSettingsSchema.parse(settings);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(validated));
  }
  return validated;
}

export function loadHistory(): PredictionRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = HistoryArraySchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : [];
  } catch {
    return [];
  }
}

export function saveHistory(records: PredictionRecord[]): PredictionRecord[] {
  const validated = HistoryArraySchema.parse(records);
  if (typeof window !== "undefined") {
    window.localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(validated));
  }
  return validated;
}

export function addPredictionToHistory(
  record: PredictionRecord
): PredictionRecord[] {
  const current = loadHistory();
  const next = [PredictionRecordSchema.parse(record), ...current].slice(0, 100);
  return saveHistory(next);
}

export function clearHistory(): void {
  if (typeof window !== "undefined") {
    window.localStorage.removeItem(HISTORY_STORAGE_KEY);
  }
}

export function classifyDirection(changePct: number): Direction {
  if (changePct > 0.15) return "bullish";
  if (changePct < -0.15) return "bearish";
  return "neutral";
}

/**
 * Resolves pending predictions whose targetAt <= now using current live prices.
 */
export function resolveHistoryOutcomes(
  records: PredictionRecord[],
  livePrices: Partial<Record<CryptoSymbol, number>>,
  now = Date.now()
): { updated: PredictionRecord[]; resolvedCount: number } {
  let resolvedCount = 0;
  const updated = records.map((rec) => {
    if (rec.outcomeStatus !== "pending") return rec;
    if (rec.targetAt > now) return rec;
    const actualPrice = livePrices[rec.symbol];
    if (!actualPrice || actualPrice <= 0) return rec;

    const actualChangePct = Number(
      (((actualPrice - rec.entryPrice) / rec.entryPrice) * 100).toFixed(2)
    );
    const actualDirection = classifyDirection(actualChangePct);

    const isHit =
      rec.direction === actualDirection ||
      (rec.direction === "bullish" && actualChangePct > 0) ||
      (rec.direction === "bearish" && actualChangePct < 0);

    resolvedCount += 1;
    return {
      ...rec,
      actualPrice,
      actualChangePct,
      actualDirection,
      outcomeStatus: isHit ? ("hit" as const) : ("miss" as const),
      resolvedAt: now,
    };
  });

  if (resolvedCount > 0) {
    saveHistory(updated);
  }

  return { updated, resolvedCount };
}
