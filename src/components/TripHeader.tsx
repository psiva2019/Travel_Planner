"use client";

import { Trash2 } from "lucide-react";
import type { TripConfig, TripTrackingState } from "@/types/trip";

interface Props {
  trip: TripConfig;
  trips: TripConfig[];
  tracking: TripTrackingState;
  onSwitch: (tripId: string) => void;
  onDelete: (tripId: string) => void;
  onImport: () => void;
  onAnalytics: () => void;
  onReset: () => void;
  onExport: (format: "yaml" | "json" | "csv") => void;
  onMemories: () => void;
  onPreparation: () => void;
}

export default function TripHeader({
  trip,
  trips,
  tracking,
  onSwitch,
  onDelete,
  onImport,
  onAnalytics,
  onReset,
  onExport,
  onMemories,
  onPreparation,
}: Props) {
  const allInstances = [
    ...trip.days.flatMap((day) => day.instances),
    ...Object.values(tracking.customInstancesByDay).flat(),
  ];
  const visited = allInstances.filter(
    (instance) => tracking.instances[instance.id]?.status === "visited"
  ).length;
  const planned = allInstances.reduce((sum, instance) => {
    const override = tracking.instances[instance.id]?.plannedCostOverride;
    return sum + (override ?? instance.plannedCost);
  }, 0);
  const actual = allInstances.reduce((sum, instance) => {
    const state = tracking.instances[instance.id];
    if (!state) return sum;
    const lineItems = state.subExpenses.reduce((line, item) => line + item.amount, 0);
    return sum + (state.directActualCost || 0) + lineItems;
  }, 0);
  const progress = allInstances.length ? (visited / allInstances.length) * 100 : 0;
  const balance = planned - actual;
  const budgetRemaining = trip.budget === undefined ? balance : trip.budget - actual;
  const fmt = (amount: number) =>
    `${trip.currency.symbol}${amount.toLocaleString(undefined, {
      maximumFractionDigits: 2,
    })}`;

  return (
    <header className="travel-header z-40 border-b border-slate-800/80 bg-[#090b0a]/95 backdrop-blur">
      <div className="travel-header-inner mx-auto max-w-7xl px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="travel-kicker text-xs font-bold uppercase tracking-[0.18em] text-emerald-700">Trip command center</p>
            <h1 className="travel-title truncate text-lg font-black text-slate-950 sm:text-2xl">{trip.title}</h1>
          </div>
          <div className="flex items-center gap-2">
            <select
              aria-label="Switch trip"
              value={trip.id}
              onChange={(event) => onSwitch(event.target.value)}
              className="max-w-28 rounded-xl border border-slate-200 bg-white px-2 py-2 text-xs font-semibold text-slate-800 sm:max-w-36 sm:text-sm"
            >
              {trips.map((item) => (
                <option key={item.id} value={item.id}>{item.title}</option>
              ))}
            </select>
            <button
              aria-label="Delete active trip"
              onClick={() => onDelete(trip.id)}
              className="hidden h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 hover:text-rose-600 sm:flex"
            >
              <Trash2 size={17} />
            </button>
          </div>
        </div>
        <div className="travel-meta mt-2 flex items-center justify-between gap-3">
          <p className="truncate text-sm text-slate-600">
            {trip.subtitle ? `${trip.subtitle} · ` : ""}
            {trip.startDate || trip.endDate
              ? `${trip.startDate || ""}${trip.endDate ? ` – ${trip.endDate}` : ""}`
              : ""}
          </p>
          {trip.travelers ? (
            <span className="shrink-0 rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800">
              {trip.travelers} traveler{trip.travelers === 1 ? "" : "s"}
            </span>
          ) : null}
        </div>

        <div className="travel-actions mt-3">
          <label className="tools-dropdown">
            <span>Tools</span>
            <select
              aria-label="Trip tools"
              defaultValue=""
              onChange={(event) => {
                const action = event.target.value;
                event.target.value = "";
                if (action === "import") onImport();
                if (action === "analytics") onAnalytics();
                if (action === "memories") onMemories();
                if (action === "preparation") onPreparation();
                if (action === "yaml") onExport("yaml");
                if (action === "json") onExport("json");
                if (action === "csv") onExport("csv");
                if (action === "reset") onReset();
              }}
            >
              <option value="" disabled>Select tool</option>
              <option value="import">Import trip</option>
              <option value="analytics">Analytics</option>
              <option value="memories">Memories</option>
              <option value="preparation">Preparation</option>
              <option value="yaml">Download YAML</option>
              <option value="json">Download JSON</option>
              <option value="csv">Download CSV</option>
              <option value="reset">Reset progress</option>
            </select>
          </label>
        </div>

        <div className="travel-stats mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
          {[
            { label: "Places visited", value: `${visited} / ${allInstances.length}`, accent: "text-emerald-700" },
            { label: "Planned budget", value: fmt(planned), accent: "text-slate-900" },
            { label: "Actual spent", value: fmt(actual), accent: "text-slate-900" },
            {
              label: trip.budget === undefined
                ? (balance >= 0 ? "Budget balance" : "Overspend")
                : (budgetRemaining >= 0 ? "Trip budget remaining" : "Over trip budget"),
              value: trip.budget === undefined ? fmt(Math.abs(balance)) : fmt(Math.abs(budgetRemaining)),
              accent: budgetRemaining >= 0 ? "text-emerald-700" : "text-rose-600",
            },
          ].map((card) => (
            <div key={card.label} className="travel-stat rounded-2xl border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
              <p className="travel-stat-label text-[10px] font-bold uppercase tracking-wide text-slate-500">{card.label}</p>
              <p className={`travel-stat-value mt-1 text-base font-black ${card.accent}`}>{card.value}</p>
              {card.label === "Places visited" ? (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                  <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${progress}%` }} />
                </div>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </header>
  );
}
