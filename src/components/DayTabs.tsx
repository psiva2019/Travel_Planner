"use client";

import type { TripConfig, TripTrackingState } from "@/types/trip";

interface Props {
  trip: TripConfig;
  tracking: TripTrackingState;
  activeDay: number | "all";
  onChange: (day: number | "all") => void;
}

export default function DayTabs({ trip, tracking, activeDay, onChange }: Props) {
  return (
    <nav className="day-tabs sticky top-[210px] z-30 border-b border-slate-800 bg-[#090b0a]/95 px-4 py-2 backdrop-blur sm:top-[220px]">
      <div className="mx-auto flex max-w-7xl gap-2 overflow-x-auto">
        {[{ dayNumber: "all" as const, title: "All Days", date: undefined }, ...trip.days].map((day) => {
          if (day.dayNumber === "all") {
            return (
              <button key="all" onClick={() => onChange("all")} className={`day-tab ${activeDay === "all" ? "day-tab-active" : ""}`}>
                All Days
              </button>
            );
          }
          const base = day.instances;
          const custom = tracking.customInstancesByDay[day.dayNumber] || [];
          const instances = [...base, ...custom];
          const visited = instances.filter((instance) => tracking.instances[instance.id]?.status === "visited").length;
          const actual = instances.reduce((sum, instance) => {
            const state = tracking.instances[instance.id];
            return sum + (state?.subExpenses?.length
              ? state.subExpenses.reduce((line, item) => line + item.amount, 0)
              : state?.directActualCost || 0);
          }, 0);
          const planned = instances.reduce((sum, instance) => sum + (tracking.instances[instance.id]?.plannedCostOverride ?? instance.plannedCost), 0);
          return (
            <button key={day.dayNumber} onClick={() => onChange(day.dayNumber)} className={`day-tab min-w-[150px] ${activeDay === day.dayNumber ? "day-tab-active" : ""}`}>
              <span className="block text-left text-xs font-bold">Day {day.dayNumber}</span>
              <span className="block truncate text-left text-[10px] opacity-75">{day.date || day.title}</span>
              <span className="mt-1 flex justify-between text-[10px]"><span>{visited}/{instances.length} visited</span><span>{trip.currency.symbol}{actual}/{trip.currency.symbol}{planned}</span></span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
