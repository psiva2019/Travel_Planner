import { NextRequest, NextResponse } from "next/server";
import { fetchMarketData, MarketDataError } from "@/lib/market-data";
import {
  ChartIntervalSchema,
  CryptoSymbolSchema,
  MarketSourceSchema,
} from "@/lib/schemas";

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;

  const symbolParsed = CryptoSymbolSchema.safeParse(
    searchParams.get("symbol") ?? "BTC"
  );
  const sourceParsed = MarketSourceSchema.safeParse(
    searchParams.get("source") ?? "auto"
  );
  const intervalParsed = ChartIntervalSchema.safeParse(
    searchParams.get("interval") ?? "1h"
  );

  if (!symbolParsed.success || !sourceParsed.success || !intervalParsed.success) {
    return NextResponse.json(
      {
        error: "Invalid query parameters",
        details: {
          symbol: symbolParsed.success ? undefined : "Must be BTC or ETH",
          source: sourceParsed.success
            ? undefined
            : "Must be auto, binance, or coingecko",
          interval: intervalParsed.success
            ? undefined
            : "Must be 15m, 1h, 4h, or 1d",
        },
      },
      { status: 400 }
    );
  }

  try {
    const data = await fetchMarketData(
      symbolParsed.data,
      sourceParsed.data,
      intervalParsed.data
    );
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof MarketDataError) {
      return NextResponse.json(
        {
          error: err.message,
          source: err.source,
          statusCode: err.statusCode ?? 502,
        },
        { status: err.statusCode && err.statusCode >= 400 ? err.statusCode : 502 }
      );
    }
    return NextResponse.json(
      { error: "Unexpected error fetching live market data" },
      { status: 500 }
    );
  }
}
