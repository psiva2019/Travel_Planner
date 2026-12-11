import { NextRequest, NextResponse } from "next/server";
import { fetchCryptoNews } from "@/lib/market-news";
import { CryptoSymbolSchema } from "@/lib/schemas";

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const symbolParsed = CryptoSymbolSchema.safeParse(
    searchParams.get("symbol") ?? "BTC"
  );

  if (!symbolParsed.success) {
    return NextResponse.json(
      { error: "Invalid symbol; must be BTC or ETH" },
      { status: 400 }
    );
  }

  const news = await fetchCryptoNews(symbolParsed.data, 12);
  return NextResponse.json(news, {
    headers: { "Cache-Control": "no-store" },
  });
}
