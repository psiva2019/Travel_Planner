import Link from "next/link";
import { ArrowLeft, Map, Wallet, Download } from "lucide-react";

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
          <h1 className="text-lg font-bold text-white">Travel Planner</h1>
          <p className="text-xs leading-relaxed text-slate-300">
            Mobile-first trip itinerary and expense tracker with dark theme,
            local saved progress, YAML and JSON import, and budget analytics.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Map className="h-4 w-4 text-emerald-400" />
            <h2>Itinerary Planning</h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            Organize each trip day, switch between saved trips, add stops,
            open locations in Google Maps, and track visited places.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Wallet className="h-4 w-4 text-emerald-400" />
            <h2>Budget Tracking</h2>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">
            Set planned costs, record actual expenses, split costs into line
            items, and compare spending against the trip budget.
          </p>
        </section>

        <section className="rounded-2xl border border-slate-800 bg-slate-900/80 p-4 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Download className="h-4 w-4 text-sky-400" />
            <h2>Import &amp; Export</h2>
          </div>
          <p className="text-xs text-slate-300">
            Import or export trip data as YAML or JSON, and export expense
            summaries as CSV.
          </p>
        </section>
      </main>
    </div>
  );
}
