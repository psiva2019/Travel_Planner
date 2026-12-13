import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { mockResolveCreds } = vi.hoisted(() => ({
  mockResolveCreds: vi.fn(),
}));

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, resolveEffectiveCredentials: mockResolveCreds };
});

vi.mock("@/lib/coin-scanner", () => ({
  scanHighVolumeCoins: vi.fn(async () => ({
    scannedAt: 1700000000000,
    interval: "1h",
    source: "binance-spot",
    futuresIncluded: false,
    coins: [
      {
        symbol: "BTC",
        pair: "BTCUSDT",
        price: 100000,
        changePercent24h: 2.5,
        quoteVolume24h: 5_000_000_000,
        high24h: 101000,
        low24h: 97000,
        rsi14: 58.2,
        overallBias: "bullish",
        score: 82,
        suggestedAction: "LONG",
        reason: "BULLISH (5B/1S), RSI 58.2, 24h +2.50%",
      },
      {
        symbol: "ETH",
        pair: "ETHUSDT",
        price: 4000,
        changePercent24h: -1.2,
        quoteVolume24h: 2_000_000_000,
        high24h: 4100,
        low24h: 3900,
        rsi14: 44.1,
        overallBias: "bearish",
        score: 61,
        suggestedAction: "SHORT",
        reason: "BEARISH (1B/4S), RSI 44.1, 24h -1.20%",
      },
    ],
    bestCoin: {
      symbol: "BTC",
      pair: "BTCUSDT",
      price: 100000,
      changePercent24h: 2.5,
      quoteVolume24h: 5_000_000_000,
      high24h: 101000,
      low24h: 97000,
      rsi14: 58.2,
      overallBias: "bullish",
      score: 82,
      suggestedAction: "LONG",
      reason: "BULLISH (5B/1S), RSI 58.2, 24h +2.50%",
    },
  })),
}));

vi.mock("@/lib/market-news", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/market-news")>();
  return {
    ...actual,
    fetchCryptoNews: vi.fn(async () => ({
      available: true,
      articles: [
        {
          title: "Bitcoin ETF inflows surge to record high",
          source: "Cointelegraph",
          publishedAt: 1700000000000,
          url: "https://example.com/btc",
        },
      ],
    })),
  };
});

vi.mock("@/lib/ai-provider", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ai-provider")>();
  return {
    ...actual,
    runAiJson: vi.fn(async (_cfg: unknown, _prompt: string, opts?: { onModelUsed?: (m: string) => void }) => {
      opts?.onModelUsed?.("deepseek/deepseek-v4.1-flash:free");
      return {
      marketSummary: "BTC leads on ETF inflows while ETH lags.",
      newsSentiment: "bullish",
      picks: [
        {
          symbol: "BTC",
          action: "LONG",
          confidence: 0.78,
          rationale: "ETF inflows plus bullish technical alignment.",
          newsCatalyst: "Record ETF inflows",
          technicalSetup: "RSI 58, bullish bias",
          riskNote: "Watch for a pullback to support.",
        },
        {
          symbol: "DOGE",
          action: "LONG",
          confidence: 0.9,
          rationale: "Not in the scan list and must be filtered out.",
        },
      ],
      avoid: ["ETH"],
      warnings: ["Not financial advice."],
      };
    }),
  };
});

import { GET } from "@/app/api/market/scan/route";
import { AiScanResponseSchema } from "@/lib/schemas";

describe("GET /api/market/scan (AI news + technical)", () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it("merges AI picks with the deterministic scan and drops unknown symbols", async () => {
    mockResolveCreds.mockResolvedValueOnce({
      aiProvider: "openai-compatible",
      aiApiKey: "numes-key",
      aiBaseUrl: "https://api.numes.ai/v1",
      aiPredictModel: "deepseek/deepseek-v4.1-flash:free",
      aiProviderLabel: "Numes",
    });

    const req = new NextRequest("http://localhost/api/market/scan?limit=10&interval=1h");
    const res = await GET(req);
    const json = await res.json();
    const parsed = AiScanResponseSchema.parse(json);

    expect(res.status).toBe(200);
    expect(parsed.aiProvider).toBe("Numes (deepseek/deepseek-v4.1-flash:free)");
    expect(parsed.aiModelUsed).toBe("deepseek/deepseek-v4.1-flash:free");
    expect(parsed.ai).not.toBeNull();
    expect(parsed.ai?.picks).toHaveLength(1);
    expect(parsed.ai?.picks[0].symbol).toBe("BTC");
    expect(parsed.aiError).toBeNull();
    expect(parsed.newsStatus).toContain("headlines");
    expect(parsed.newsHeadlines).toHaveLength(1);
    expect(parsed.coins).toHaveLength(2);
  });

  it("returns the deterministic scan with an aiError when no AI model is configured", async () => {
    mockResolveCreds.mockResolvedValueOnce({
      aiProvider: "openai-compatible",
      aiApiKey: null,
      geminiApiKey: null,
    });

    const req = new NextRequest("http://localhost/api/market/scan?limit=10&interval=1h");
    const res = await GET(req);
    const json = await res.json();
    const parsed = AiScanResponseSchema.parse(json);

    expect(res.status).toBe(200);
    expect(parsed.ai).toBeNull();
    expect(parsed.aiError).toContain("not configured");
    expect(parsed.coins).toHaveLength(2);
  });

  it("skips AI entirely when ai=false", async () => {
    const req = new NextRequest(
      "http://localhost/api/market/scan?limit=10&interval=1h&ai=false"
    );
    const res = await GET(req);
    const json = await res.json();
    const parsed = AiScanResponseSchema.parse(json);

    expect(res.status).toBe(200);
    expect(parsed.ai).toBeNull();
    expect(parsed.aiProvider).toBeNull();
    expect(mockResolveCreds).not.toHaveBeenCalled();
  });
});
