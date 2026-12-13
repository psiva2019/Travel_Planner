import { fetchWithTimeout } from "./http";
import { createLogger } from "./logger";
import { getCoinMeta, type CryptoSymbol } from "./schemas";

const log = createLogger("market-news");

export interface NewsHeadline {
  title: string;
  source: string;
  publishedAt: number; // epoch ms
  url: string;
}

export interface NewsSentiment {
  label: "bullish" | "bearish" | "neutral";
  score: number; // -1 to 1
  bullishCount: number;
  bearishCount: number;
  neutralCount: number;
}

const BULLISH_TERMS = [
  "surge",
  "rally",
  "gain",
  "gains",
  "bull",
  "bullish",
  "soar",
  "soars",
  "breakout",
  "inflow",
  "inflows",
  "adopt",
  "adoption",
  "approve",
  "approval",
  "etf",
  "ath",
  "record high",
  "upgrade",
  "rebound",
  "buy",
];

const BEARISH_TERMS = [
  "drop",
  "drops",
  "fall",
  "falls",
  "crash",
  "bear",
  "bearish",
  "plunge",
  "sell-off",
  "selloff",
  "outflow",
  "outflows",
  "hack",
  "hacked",
  "exploit",
  "flaw",
  "vulnerability",
  "ban",
  "lawsuit",
  "sec",
  "loss",
  "losses",
  "decline",
  "liquidation",
  "fear",
];

/**
 * Computes deterministic lexicon-based sentiment from live news headlines.
 */
export function analyzeNewsSentiment(articles: NewsHeadline[]): NewsSentiment {
  if (articles.length === 0) {
    return {
      label: "neutral",
      score: 0,
      bullishCount: 0,
      bearishCount: 0,
      neutralCount: 0,
    };
  }

  let bullishCount = 0;
  let bearishCount = 0;
  let neutralCount = 0;

  for (const article of articles) {
    const lower = article.title.toLowerCase();
    let hits = 0;
    for (const term of BULLISH_TERMS) {
      if (lower.includes(term)) hits += 1;
    }
    for (const term of BEARISH_TERMS) {
      if (lower.includes(term)) hits -= 1;
    }
    if (hits > 0) bullishCount += 1;
    else if (hits < 0) bearishCount += 1;
    else neutralCount += 1;
  }

  const score = Number(
    ((bullishCount - bearishCount) / articles.length).toFixed(2)
  );
  const label: NewsSentiment["label"] =
    score >= 0.15 ? "bullish" : score <= -0.15 ? "bearish" : "neutral";

  return {
    label,
    score,
    bullishCount,
    bearishCount,
    neutralCount,
  };
}

export interface MarketNewsResult {
  articles: NewsHeadline[];
  available: boolean;
  error?: string;
}

function stripCdataAndEntities(raw: string): string {
  const withoutCdata = raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .trim();
  return withoutCdata
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const match = block.match(
    new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i")
  );
  return match ? stripCdataAndEntities(match[1]) : "";
}

/**
 * Parses RSS 2.0 XML into NewsHeadline items.
 */
export function parseRssHeadlines(
  xml: string,
  sourceName: string,
  limit = 12
): NewsHeadline[] {
  const items = xml.match(/<item\b[\s\S]*?<\/item>/gi) ?? [];
  const results: NewsHeadline[] = [];

  for (const itemXml of items) {
    if (results.length >= limit) break;
    const title = extractTag(itemXml, "title");
    const link = extractTag(itemXml, "link") || extractTag(itemXml, "guid");
    const pubDateRaw = extractTag(itemXml, "pubDate");
    const parsedTime = pubDateRaw ? Date.parse(pubDateRaw) : 0;

    if (title && link) {
      results.push({
        title,
        source: sourceName,
        publishedAt: Number.isFinite(parsedTime) && parsedTime > 0 ? parsedTime : 0,
        url: link,
      });
    }
  }

  return results;
}

async function fetchRssFeed(
  url: string,
  sourceName: string,
  limit: number
): Promise<NewsHeadline[]> {
  const res = await fetchWithTimeout(
    url,
    {
      cache: "no-store",
      headers: {
        Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
        "User-Agent": "CryptoAIPredictor/1.0",
      },
    },
    7000
  );

  if (!res.ok) {
    throw new Error(`${sourceName} RSS returned HTTP ${res.status}`);
  }

  const xml = await res.text();
  const articles = parseRssHeadlines(xml, sourceName, limit);
  if (articles.length === 0) {
    throw new Error(`${sourceName} RSS returned no headlines`);
  }
  return articles;
}

/**
 * Fetches live public crypto news headlines from CoinTelegraph RSS (tag-filtered)
 * with CoinDesk RSS fallback. No API key required; never fabricates headlines.
 */
export async function fetchCryptoNews(
  symbol: CryptoSymbol,
  limit = 12
): Promise<MarketNewsResult> {
  const tag = getCoinMeta(symbol).newsTag;
  const primaryUrl = `https://cointelegraph.com/rss/tag/${tag}`;
  const fallbackUrl = "https://www.coindesk.com/arc/outboundfeeds/rss/";

  const startedAt = Date.now();
  log.info("news fetch start", { symbol, tag, limit });
  try {
    const articles = await fetchRssFeed(primaryUrl, "Cointelegraph", limit);
    log.info("news fetch ok", {
      symbol,
      source: "Cointelegraph",
      headlines: articles.length,
      ms: Date.now() - startedAt,
    });
    return { articles, available: true };
  } catch (primaryErr) {
    log.warn("primary news feed failed, trying fallback", {
      symbol,
      source: "Cointelegraph",
      error: primaryErr instanceof Error ? primaryErr.message : String(primaryErr),
    });
    try {
      const articles = await fetchRssFeed(fallbackUrl, "CoinDesk", limit);
      log.info("news fetch ok", {
        symbol,
        source: "CoinDesk",
        headlines: articles.length,
        ms: Date.now() - startedAt,
      });
      return { articles, available: true };
    } catch (fallbackErr) {
      const msg1 =
        primaryErr instanceof Error ? primaryErr.message : "Primary RSS failed";
      const msg2 =
        fallbackErr instanceof Error
          ? fallbackErr.message
          : "Fallback RSS failed";
      log.error("news fetch failed", {
        symbol,
        ms: Date.now() - startedAt,
        primary: msg1,
        fallback: msg2,
      });
      return {
        articles: [],
        available: false,
        error: `News feeds unavailable (${msg1}; ${msg2})`,
      };
    }
  }
}
