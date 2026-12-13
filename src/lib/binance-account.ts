import { createHmac } from "node:crypto";
import { resolveEffectiveCredentials } from "./auth";
import { fetchWithTimeout } from "./http";
import { fetchBinanceMarket } from "./market-data";
import type { BinanceMarketType, CryptoSymbol } from "./schemas";

export interface BinanceBalanceSizing {
  available: boolean;
  marketType: BinanceMarketType;
  symbol: CryptoSymbol;
  pair: string;
  availableUsdt: number;
  allocationPct: number;
  allocatedUsdt: number;
  referencePrice: number;
  suggestedQty: number;
  note: string;
}

function signQuery(queryString: string, secret: string): string {
  return createHmac("sha256", secret).update(queryString).digest("hex");
}

/**
 * Reads available USDT balance and computes allocation-based order quantity
 * for Binance USD-M Futures or Spot. Never throws on missing credentials;
 * returns a structured status with `available: false`.
 */
export async function fetchBinanceBalanceSizing(
  marketType: BinanceMarketType,
  symbol: CryptoSymbol,
  allocationPct = 10,
  leverage = 1
): Promise<BinanceBalanceSizing> {
  const pair = `${symbol}USDT`;
  const creds = await resolveEffectiveCredentials();
  const apiKey = creds.binanceApiKey;
  const apiSecret = creds.binanceApiSecret;

  if (!apiKey || !apiSecret) {
    return {
      available: false,
      marketType,
      symbol,
      pair,
      availableUsdt: 0,
      allocationPct,
      allocatedUsdt: 0,
      referencePrice: 0,
      suggestedQty: 0,
      note: "Binance API credentials not configured.",
    };
  }

  const timestamp = Date.now();
  const params = new URLSearchParams({
    recvWindow: "5000",
    timestamp: String(timestamp),
  });
  params.set("signature", signQuery(params.toString(), apiSecret));

  try {
    let availableUsdt = 0;
    let referencePrice = 0;

    if (marketType === "FUTURES") {
      const [balRes, priceRes] = await Promise.all([
        fetchWithTimeout(
          `https://fapi.binance.com/fapi/v2/balance?${params.toString()}`,
          { cache: "no-store", headers: { "X-MBX-APIKEY": apiKey } },
          8000
        ),
        fetchWithTimeout(
          `https://fapi.binance.com/fapi/v1/ticker/price?symbol=${pair}`,
          { cache: "no-store" },
          8000
        ),
      ]);

      if (!balRes.ok) {
        const err = (await balRes.json().catch(() => ({}))) as { msg?: string };
        return {
          available: false,
          marketType,
          symbol,
          pair,
          availableUsdt: 0,
          allocationPct,
          allocatedUsdt: 0,
          referencePrice: 0,
          suggestedQty: 0,
          note: `Binance Futures balance HTTP ${balRes.status}${err.msg ? `: ${err.msg}` : ""}`,
        };
      }

      const balances = (await balRes.json()) as Array<{
        asset?: string;
        availableBalance?: string;
      }>;
      const usdt = balances.find((b) => b.asset === "USDT");
      availableUsdt = Number(usdt?.availableBalance ?? 0);

      if (priceRes.ok) {
        const priceJson = (await priceRes.json()) as { price?: string };
        referencePrice = Number(priceJson.price ?? 0);
      }
    } else {
      const [acctRes, market] = await Promise.all([
        fetchWithTimeout(
          `https://api.binance.com/api/v3/account?${params.toString()}`,
          { cache: "no-store", headers: { "X-MBX-APIKEY": apiKey } },
          8000
        ),
        fetchBinanceMarket(symbol, "1h"),
      ]);

      if (!acctRes.ok) {
        const err = (await acctRes.json().catch(() => ({}))) as { msg?: string };
        return {
          available: false,
          marketType,
          symbol,
          pair,
          availableUsdt: 0,
          allocationPct,
          allocatedUsdt: 0,
          referencePrice: 0,
          suggestedQty: 0,
          note: `Binance Spot account HTTP ${acctRes.status}${err.msg ? `: ${err.msg}` : ""}`,
        };
      }

      const acct = (await acctRes.json()) as {
        balances?: Array<{ asset?: string; free?: string }>;
      };
      const usdt = acct.balances?.find((b) => b.asset === "USDT");
      availableUsdt = Number(usdt?.free ?? 0);
      referencePrice = market.ticker.price;
    }

    const effectiveLeverage = marketType === "FUTURES" ? Math.max(1, leverage) : 1;
    const minNotional = marketType === "FUTURES" ? 55 : 10; // Binance Futures min notional >= $50
    const stepSize = symbol === "BTC" || symbol === "ETH" ? 0.001 : 0.01;
    const allocatedUsdt = Number(
      (availableUsdt * (allocationPct / 100)).toFixed(2)
    );
    const effectiveNotional = allocatedUsdt * effectiveLeverage;

    let suggestedQty =
      referencePrice > 0 && effectiveNotional > 0
        ? Math.floor((effectiveNotional / referencePrice) / stepSize) * stepSize
        : 0;

    let minNotionalAdjusted = false;
    if (
      referencePrice > 0 &&
      suggestedQty * referencePrice < minNotional &&
      availableUsdt * effectiveLeverage >= minNotional
    ) {
      suggestedQty =
        Math.ceil((minNotional / referencePrice) / stepSize) * stepSize;
      minNotionalAdjusted = true;
    }
    suggestedQty = Number(suggestedQty.toFixed(4));

    let note =
      marketType === "FUTURES"
        ? `FUTURES available: $${availableUsdt.toFixed(2)} USDT (${allocationPct}% margin = $${allocatedUsdt.toFixed(2)} @ ${effectiveLeverage}x -> ${suggestedQty} ${symbol}${minNotionalAdjusted ? ", bumped to meet $50+ min notional" : ""})`
        : `SPOT available: $${availableUsdt.toFixed(2)} USDT (${allocationPct}% = $${allocatedUsdt.toFixed(2)} -> ${suggestedQty} ${symbol})`;
    if (availableUsdt <= 0) {
      note = `${marketType} available USDT balance is $0.00; deposit/transfer USDT before placing orders.`;
    } else if (availableUsdt * effectiveLeverage < minNotional) {
      note = `${marketType} buying power ($${(availableUsdt * effectiveLeverage).toFixed(2)}) is below Binance $${minNotional} minimum order notional.`;
    }

    return {
      available: true,
      marketType,
      symbol,
      pair,
      availableUsdt: Number(availableUsdt.toFixed(2)),
      allocationPct,
      allocatedUsdt,
      referencePrice,
      suggestedQty,
      note,
    };
  } catch (err) {
    return {
      available: false,
      marketType,
      symbol,
      pair,
      availableUsdt: 0,
      allocationPct,
      allocatedUsdt: 0,
      referencePrice: 0,
      suggestedQty: 0,
      note:
        err instanceof Error
          ? `Balance lookup failed: ${err.message}`
          : "Balance lookup failed.",
    };
  }
}
