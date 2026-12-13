import Link from "next/link";
import { ArrowLeft, Code2, Lock, ShieldAlert, Terminal } from "lucide-react";

export default function AboutPage() {
  return (
    <div className="min-h-dvh bg-[#090d16] text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090d16]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-lg items-center justify-between px-4 py-3">
          <Link
            href="/"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to App</span>
          </Link>
          <span className="text-xs font-semibold text-slate-400">About</span>
        </div>
      </header>

      <main className="mx-auto max-w-lg space-y-4 px-4 py-5">
        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
          <h1 className="text-lg font-bold text-white">Crypto AI Predictor</h1>
          <p className="text-xs leading-relaxed text-slate-300">
            Mobile-first Progressive Web App for live BTC/ETH market tracking,
            technical indicator analysis, experimental forecasting, AI-assisted
            entry assessment, and user-confirmed Binance Futures/Spot order
            execution.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Code2 className="h-4 w-4 text-sky-400" />
            <h2>Developer Details</h2>
          </div>
          <dl className="grid grid-cols-3 gap-y-2 text-xs">
            <dt className="text-slate-400">Developer</dt>
            <dd className="col-span-2 font-medium text-slate-100">Siva</dd>

            <dt className="text-slate-400">GitHub</dt>
            <dd className="col-span-2">
              <a
                href="https://github.com/psiva2019/Trade_Assistant"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-sky-400 hover:underline"
              >
                psiva2019/Trade_Assistant
              </a>
            </dd>

            <dt className="text-slate-400">Contact</dt>
            <dd className="col-span-2">
              <a
                href="mailto:sivajaya2009@gmail.com"
                className="font-medium text-sky-400 hover:underline"
              >
                sivajaya2009@gmail.com
              </a>
            </dd>
          </dl>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Lock className="h-4 w-4 text-emerald-400" />
            <h2>Security &amp; Encrypted Key Storage</h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            Per-user AI (Numes / OpenAI-compatible / Gemini) and Binance API keys entered after Google Sign-In are
            encrypted on the server using{" "}
            <code className="text-sky-300">AES-256-GCM</code> and stored only in
            an <code className="text-sky-300">HttpOnly</code>,{" "}
            <code className="text-sky-300">SameSite=Lax</code> cookie bound to
            your verified Google account ID. Plaintext secrets are never returned
            to client JavaScript or stored in{" "}
            <code className="text-sky-300">localStorage</code>.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Terminal className="h-4 w-4 text-sky-400" />
            <h2>Tech Stack</h2>
          </div>
          <p className="text-xs text-slate-300">
            Next.js 16 App Router · React 19 · TypeScript · Tailwind CSS 4 ·
            Lightweight Charts · Zod · Vitest
          </p>
        </section>

        <section className="rounded-2xl border border-amber-500/30 bg-amber-950/20 p-4 space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-200">
            <ShieldAlert className="h-4 w-4 text-amber-400" />
            <h2>Disclaimer</h2>
          </div>
          <p className="text-[11px] leading-relaxed text-amber-200/80">
            All forecasts, technical summaries, and AI assessments are
            experimental and informational only. They do not guarantee accuracy
            and do not constitute financial or investment advice.
          </p>
        </section>
      </main>
    </div>
  );
}
