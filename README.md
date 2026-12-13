This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## AI Model Configuration (Open-Source / Numes / DeepSeek / OpenRouter / Gemini)

You can configure AI models either via the **Settings** tab (stored per-user in an AES-256-GCM encrypted `HttpOnly` cookie) or via server environment variables in `.env.local`:

```bash
# Option A: Any OpenAI-compatible endpoint (Numes, DeepSeek, OpenRouter, Groq, Ollama, OpenAI)
AI_PROVIDER=openai-compatible
AI_BASE_URL=https://api.deepseek.com/v1   # or your Numes / OpenRouter / Ollama /v1 URL
AI_API_KEY=your_api_key
AI_PREDICT_MODEL=deepseek-chat
AI_ASSESS_MODEL=deepseek-chat
# Optional: tried in order when the primary model returns 429 / provider overload
AI_FALLBACK_MODELS=deepseek/deepseek-chat-v3-0324:free,qwen/qwen3-235b-a22b:free

# Option B: Google Gemini
# AI_PROVIDER=gemini
# GEMINI_API_KEY=your_gemini_key
# GEMINI_PREDICT_MODEL=gemini-3.5-flash-lite
# GEMINI_ASSESS_MODEL=gemini-3.8-flash
```

## AI-Powered Scan (News + Technicals)

The **Scan** tab combines two layers:

1. **Deterministic technical scan** (`src/lib/coin-scanner.ts`) — ranks Binance Spot + USD-M Futures USDT pairs by 24h volume and technical alignment (RSI, MACD, EMA, Bollinger, ATR). No AI, no cost.
2. **AI analysis layer** (`/api/market/scan`) — fetches live crypto news headlines (CoinTelegraph/CoinDesk RSS), computes lexicon sentiment, then sends the technical scan + headlines to the **Predict model** to produce ranked picks with news catalysts, technical setups, and risk notes.

Toggle the **AI** button in the Scan header to enable/disable the AI layer, or call the API directly:

```bash
GET /api/market/scan?limit=10&interval=1h&ai=true
```

The response includes `coins` (deterministic), `ai` (picks/summary/sentiment), `aiProvider`, `aiError`, `newsHeadlines`, and `newsSentiment`. If the AI model is unconfigured or fails, the deterministic scan is still returned with an `aiError` explaining why.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
