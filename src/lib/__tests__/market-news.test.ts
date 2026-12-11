import { describe, expect, it } from "vitest";
import { analyzeNewsSentiment, parseRssHeadlines } from "@/lib/market-news";

describe("market news RSS parser", () => {
  it("parses CDATA links, entities, and pubDate from RSS XML", () => {
    const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0">
        <channel>
          <item>
            <title>Bitcoin &amp; Ethereum market update</title>
            <pubDate>Fri, 11 Dec 2026 11:52:08 +0000</pubDate>
            <link><![CDATA[https://cointelegraph.com/news/btc-update]]></link>
          </item>
        </channel>
      </rss>`;

    const items = parseRssHeadlines(sampleXml, "Cointelegraph", 5);
    expect(items).toHaveLength(1);
    expect(items[0].title).toBe("Bitcoin & Ethereum market update");
    expect(items[0].url).toBe("https://cointelegraph.com/news/btc-update");
    expect(items[0].source).toBe("Cointelegraph");
    expect(items[0].publishedAt).toBeGreaterThan(0);
  });

  it("scores bullish and bearish news headlines", () => {
    const sentiment = analyzeNewsSentiment([
      { title: "Bitcoin surge on ETF inflow", source: "Test", publishedAt: 1, url: "https://a" },
      { title: "ETH rally continues on upgrade", source: "Test", publishedAt: 2, url: "https://b" },
      { title: "Exchange hack causes minor drop", source: "Test", publishedAt: 3, url: "https://c" },
    ]);
    expect(sentiment.bullishCount).toBe(2);
    expect(sentiment.bearishCount).toBe(1);
    expect(sentiment.label).toBe("bullish");
  });
});
