"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Menu, PanelLeftClose, PanelLeftOpen, X } from "lucide-react";
import TripHeader from "./TripHeader";
import DayTabs from "./DayTabs";
import InstanceCard from "./InstanceCard";
import ImportTripModal from "./ImportTripModal";
import AddStopModal from "./AddStopModal";
import AnalyticsModal from "./AnalyticsModal";
import MemoriesScreen from "./MemoriesScreen";
import PreparationScreen from "./PreparationScreen";
import type {
  InstanceTrackingState,
  TripConfig,
  TripInstance,
  TripTrackingState,
  PaymentMode,
} from "@/types/trip";
import { parseTripContent, exportTripToYaml, exportTripToJson, exportExpensesToCsv } from "@/lib/tripParser";
import {
  deleteImportedTrip,
  loadTripConfig,
  loadTripRegistry,
  loadTripTrackingState,
  resetTripTrackingState,
  saveTripConfig,
  saveTripTrackingState,
} from "@/lib/storage";

function blankState(instanceId: string): InstanceTrackingState {
  return {
    status: "planned",
    paymentMode: "Other",
    subExpenses: [],
    userNotes: "",
    photos: [],
    packingItems: [],
  };
}

export default function TripApp() {
  const [trip, setTrip] = useState<TripConfig | null>(null);
  const [trips, setTrips] = useState<TripConfig[]>([]);
  const [tracking, setTracking] = useState<TripTrackingState | null>(null);
  const [activeDay, setActiveDay] = useState<number | "all">("all");
  const [importOpen, setImportOpen] = useState(false);
  const [analyticsOpen, setAnalyticsOpen] = useState(false);
  const [addDay, setAddDay] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [screen, setScreen] = useState<"planner" | "memories" | "preparation">("planner");
  const [viewMode, setViewMode] = useState<"grid" | "focused">("grid");
  const [focusedInstanceId, setFocusedInstanceId] = useState("");

  useEffect(() => {
    const savedView = window.localStorage.getItem("trip_planner_view_mode");
    const savedInstance = window.localStorage.getItem("trip_planner_focused_instance");
    if (savedView === "grid" || savedView === "focused") setViewMode(savedView);
    if (savedInstance) setFocusedInstanceId(savedInstance);
  }, []);

  useEffect(() => {
    window.localStorage.setItem("trip_planner_view_mode", viewMode);
  }, [viewMode]);

  useEffect(() => {
    if (focusedInstanceId) {
      window.localStorage.setItem("trip_planner_focused_instance", focusedInstanceId);
    }
  }, [focusedInstanceId]);

  useEffect(() => {
    async function bootstrap() {
      const registry = loadTripRegistry();
      let loaded = registry.map(loadTripConfig).filter((item): item is TripConfig => !!item);

      const keralaIndex = loaded.findIndex((item) => item.id === "kerala-dec2026");
      if (keralaIndex >= 0) {
        try {
          const response = await fetch("/trips/kerala-dec2026.yaml");
          if (response.ok) {
            const fresh = parseTripContent(await response.text());
            const local = loaded[keralaIndex];
            const costs = new Map(
              fresh.days.flatMap((day) =>
                day.instances.map((instance) => [instance.id, instance.plannedCost] as const)
              )
            );
            const merged: TripConfig = {
              ...fresh,
              days: local.days.map((day) => {
                const freshDay = fresh.days.find((item) => item.dayNumber === day.dayNumber);
                return {
                  ...day,
                  dressCode: freshDay?.dressCode,
                  instances: day.instances.map((instance) => ({
                  ...instance,
                  plannedCost: costs.get(instance.id) ?? instance.plannedCost,
                })),
                };
              }),
            };
            saveTripConfig(merged);
            loaded[keralaIndex] = merged;
          }
        } catch {
          // Keep the saved Kerala trip usable if the bundled refresh cannot be fetched.
        }
      }

      if (!loaded.length) {
        const starters = [
          ["/trips/kerala-dec2026.yaml", "yaml"],
          ["/trips/sample-trip.yaml", "yaml"],
          ["/trips/sample-trip.json", "json"],
        ] as const;
        for (const [url] of starters) {
          try {
            const response = await fetch(url);
            if (!response.ok) continue;
            const config = parseTripContent(await response.text());
            saveTripConfig(config);
            loaded.push(config);
          } catch {
            // Continue to the next starter so a single malformed file cannot block the app.
          }
        }
      }

      if (!loaded.length) return;
      setTrips(loaded);
      const activeId =
        window.localStorage.getItem("trip_tracker_active") ||
        loaded.find((item) => item.id === "kerala-dec2026")?.id ||
        loaded[0].id;
      const active = loaded.find((item) => item.id === activeId) || loaded[0];
      setTrip(active);
      setTracking(loadTripTrackingState(active));
    }
    void bootstrap();
  }, []);

  function persistTracking(next: TripTrackingState) {
    setTracking(next);
    saveTripTrackingState(next);
  }

  function switchTrip(tripId: string) {
    const next = trips.find((item) => item.id === tripId);
    if (!next) return;
    window.localStorage.setItem("trip_tracker_active", tripId);
    setTrip(next);
    setTracking(loadTripTrackingState(next));
    setActiveDay("all");
    setScreen("planner");
    setViewMode("grid");
    setFocusedInstanceId("");
  }

  function loadImported(nextTrip: TripConfig) {
    saveTripConfig(nextTrip);
    setTrips((current) => {
      const without = current.filter((item) => item.id !== nextTrip.id);
      return [...without, nextTrip];
    });
    window.localStorage.setItem("trip_tracker_active", nextTrip.id);
    setTrip(nextTrip);
    setTracking(loadTripTrackingState(nextTrip));
    setActiveDay("all");
    setScreen("planner");
    setViewMode("grid");
    setFocusedInstanceId("");
  }

  function deleteTrip(tripId: string) {
    if (!window.confirm("Delete this imported trip and its progress?")) return;
    deleteImportedTrip(tripId);
    const remaining = trips.filter((item) => item.id !== tripId);
    setTrips(remaining);
    if (remaining.length) {
      switchTrip(remaining[0].id);
    } else {
      setTrip(null);
      setTracking(null);
    }
  }

  function updateInstance(instanceId: string, state: InstanceTrackingState) {
    if (!trip || !tracking) return;
    persistTracking({
      ...tracking,
      instances: { ...tracking.instances, [instanceId]: state },
      updatedAt: new Date().toISOString(),
    });
  }

  function addCustom(instance: TripInstance, actualCost: number, paymentMode: PaymentMode, notes: string) {
    if (!trip || !tracking || addDay === null) return;
    const dayInstances = tracking.customInstancesByDay[addDay] || [];
    const next: TripTrackingState = {
      ...tracking,
      customInstancesByDay: { ...tracking.customInstancesByDay, [addDay]: [...dayInstances, instance] },
      instances: {
        ...tracking.instances,
        [instance.id]: {
          status: "planned",
          directActualCost: actualCost,
          paymentMode,
          subExpenses: [],
          userNotes: notes,
        },
      },
      updatedAt: new Date().toISOString(),
    };
    persistTracking(next);
  }

  function deleteCustom(dayNumber: number, instanceId: string) {
    if (!tracking) return;
    if (!window.confirm("Delete this custom stop?")) return;
    const instances = { ...tracking.instances };
    delete instances[instanceId];
    persistTracking({
      ...tracking,
      instances,
      customInstancesByDay: {
        ...tracking.customInstancesByDay,
        [dayNumber]: (tracking.customInstancesByDay[dayNumber] || []).filter((item) => item.id !== instanceId),
      },
      updatedAt: new Date().toISOString(),
    });
  }

  function resetProgress() {
    if (!trip) return;
    if (!window.confirm("Reset all visited states, costs and notes for this trip?")) return;
    setTracking(resetTripTrackingState(trip));
  }

  function handleDayChange(day: number | "all") {
    setActiveDay(day);
    setScreen("planner");
    setViewMode("grid");
    setMenuOpen(false);
    if (day === "all") {
      setFocusedInstanceId("");
    } else {
      const firstInstance = trip?.days
        .find((item) => item.dayNumber === day)
        ?.instances[0];
      setFocusedInstanceId(firstInstance?.id || "");
    }
  }

  function download(format: "yaml" | "json" | "csv") {
    if (!trip || !tracking) return;
    const content = format === "yaml"
      ? exportTripToYaml(trip, tracking)
      : format === "json"
        ? exportTripToJson(trip, tracking)
        : exportExpensesToCsv(trip, tracking);
    const blob = new Blob([content], { type: format === "csv" ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${trip.id}.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  const visibleDays = useMemo(() => {
    if (!trip) return [];
    return activeDay === "all" ? trip.days : trip.days.filter((day) => day.dayNumber === activeDay);
  }, [trip, activeDay]);

  const allPlanInstances = useMemo(() => {
    if (!trip) return [];
    return trip.days.flatMap((day) => [
      ...day.instances.map((instance) => ({ day, instance })),
      ...(tracking?.customInstancesByDay[day.dayNumber] || []).map((instance) => ({ day, instance })),
    ]);
  }, [trip, tracking]);

  const focusedEntry = allPlanInstances.find(({ instance }) => instance.id === focusedInstanceId);

  function moveFocused(direction: -1 | 1) {
    if (!allPlanInstances.length) return;
    const currentIndex = focusedEntry
      ? allPlanInstances.findIndex(({ instance }) => instance.id === focusedEntry.instance.id)
      : 0;
    const nextIndex = (currentIndex + direction + allPlanInstances.length) % allPlanInstances.length;
    setFocusedInstanceId(allPlanInstances[nextIndex].instance.id);
  }

  if (!trip || !tracking) {
    return (
      <main className="travel-app flex min-h-screen items-center justify-center bg-[#090b0a] text-slate-100">
        <div className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-4 border-emerald-100 border-t-emerald-600" />
          <p className="mt-3 font-bold text-slate-400">Loading trip...</p>
        </div>
      </main>
    );
  }

  return (
    <main className="travel-app min-h-screen bg-[#090b0a] text-slate-100">
      <header className="mobile-menu-bar">
        <button type="button" aria-label="Open trip menu" onClick={() => setMenuOpen(true)}>
          <Menu size={20} />
        </button>
        <div className="min-w-0">
          <p>Travel Planner</p>
          <strong className="truncate">{trip.title}</strong>
        </div>
      </header>
      {menuOpen ? (
        <button
          type="button"
          aria-label="Close trip menu"
          className="mobile-menu-overlay"
          onClick={() => setMenuOpen(false)}
        />
      ) : null}
      <div className={`travel-shell ${sidebarCollapsed ? "sidebar-collapsed" : ""}`}>
        <aside className={`travel-sidebar ${menuOpen ? "menu-open" : ""}`}>
          <button type="button" className="mobile-sidebar-close" aria-label="Close trip menu" onClick={() => setMenuOpen(false)}>
            <X size={20} />
          </button>
          <button
            type="button"
            className="sidebar-collapse-button"
            aria-label={sidebarCollapsed ? "Expand trip menu" : "Collapse trip menu"}
            onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
          <TripHeader
            trip={trip}
            trips={trips}
            tracking={tracking}
            onSwitch={switchTrip}
            onDelete={deleteTrip}
            onImport={() => setImportOpen(true)}
            onAnalytics={() => setAnalyticsOpen(true)}
            onReset={resetProgress}
            onExport={download}
            onMemories={() => {
              setScreen("memories");
              setMenuOpen(false);
            }}
            onPreparation={() => {
              setScreen("preparation");
              setMenuOpen(false);
            }}
          />
          <DayTabs trip={trip} tracking={tracking} activeDay={activeDay} onChange={handleDayChange} />
        </aside>
        <div className="travel-content">
        {screen === "memories" ? (
          <MemoriesScreen
            tripId={trip.id}
            onClose={() => handleDayChange(1)}
          />
        ) : screen === "preparation" ? (
          <PreparationScreen
            trip={trip}
            tracking={tracking}
            onUpdate={(instanceId, state) => updateInstance(instanceId, state)}
            onOverallUpdate={(items) => persistTracking({
              ...tracking,
              overallPackingItems: items,
              updatedAt: new Date().toISOString(),
            })}
            onClose={() => handleDayChange(1)}
          />
        ) : (
          <>
            <div className="instance-view-toolbar">
              <div className="instance-view-modes">
                <button
                  type="button"
                  className={viewMode === "grid" ? "active" : ""}
                  onClick={() => setViewMode("grid")}
                >
                  Grid
                </button>
                <button
                  type="button"
                  className={viewMode === "focused" ? "active" : ""}
                  onClick={() => {
                    setViewMode("focused");
                    if (!focusedInstanceId) setFocusedInstanceId(allPlanInstances[0]?.instance.id || "");
                  }}
                >
                  Full screen
                </button>
              </div>
              {viewMode === "focused" ? (
                <div className="instance-view-controls">
                  <button type="button" aria-label="Previous instance" onClick={() => moveFocused(-1)}>
                    <ChevronLeft size={18} />
                    <span>Prev</span>
                  </button>
                  <select
                    aria-label="Select instance"
                    value={focusedInstanceId}
                    onChange={(event) => setFocusedInstanceId(event.target.value)}
                  >
                    {allPlanInstances.map(({ day, instance }) => (
                      <option key={instance.id} value={instance.id}>
                        Day {day.dayNumber} · {instance.title}
                      </option>
                    ))}
                  </select>
                  <button type="button" aria-label="Next instance" onClick={() => moveFocused(1)}>
                    <span>Next</span>
                    <ChevronRight size={18} />
                  </button>
                </div>
              ) : null}
            </div>
            {viewMode === "focused" && focusedEntry ? (
              <section className="focused-instance-view">
                <div className="focused-instance-heading">
                  <p>Day {focusedEntry.day.dayNumber} · {focusedEntry.day.date || focusedEntry.day.title}</p>
                  {focusedEntry.day.dressCode ? <span>👗 {focusedEntry.day.dressCode}</span> : null}
                </div>
                <InstanceCard
                  trip={trip}
                  instance={focusedEntry.instance}
                  dressCode={focusedEntry.day.dressCode}
                  dayNumber={focusedEntry.day.dayNumber}
                  state={tracking.instances[focusedEntry.instance.id] || blankState(focusedEntry.instance.id)}
                  onChange={(state) => updateInstance(focusedEntry.instance.id, state)}
                  onDeleteCustom={focusedEntry.instance.isCustom
                    ? () => deleteCustom(focusedEntry.day.dayNumber, focusedEntry.instance.id)
                    : undefined}
                />
              </section>
            ) : visibleDays.map((day) => {
          const custom = tracking.customInstancesByDay[day.dayNumber] || [];
          const instances = [...day.instances, ...custom];
          return (
            <section key={day.dayNumber} className="day-section mb-8">
              <div className="day-banner mb-4 flex items-end justify-between rounded-2xl border-l-4 border-emerald-600 bg-white px-4 py-3 shadow-sm">
                <div>
                  <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Day {day.dayNumber}</p>
                  <h2 className="mt-1 text-lg font-black text-slate-950">{day.title}</h2>
                  {day.date ? <p className="mt-1 text-sm text-slate-500">{day.date}</p> : null}
                  {day.dressCode ? (
                    <p className="day-dress-code mt-2 inline-flex rounded-full border border-emerald-700/40 bg-emerald-950/40 px-2.5 py-1 text-xs font-bold text-emerald-300">
                      👗 {day.dressCode}
                    </p>
                  ) : null}
                </div>
                {day.baseLocation ? <span className="hidden rounded-full bg-teal-50 px-3 py-1 text-xs font-bold text-teal-800 sm:inline">{day.baseLocation}</span> : null}
              </div>
              <div className="stop-card-grid grid grid-cols-2 gap-1.5 lg:grid-cols-3 lg:gap-4">
                {instances.map((instance) => (
                  <InstanceCard
                    key={instance.id}
                    trip={trip}
                    instance={instance}
                    dressCode={day.dressCode}
                    dayNumber={day.dayNumber}
                    state={tracking.instances[instance.id] || blankState(instance.id)}
                    onChange={(state) => updateInstance(instance.id, state)}
                    onDeleteCustom={instance.isCustom ? () => deleteCustom(day.dayNumber, instance.id) : undefined}
                  />
                ))}
              </div>
              <button onClick={() => setAddDay(day.dayNumber)} className="mt-5 min-h-12 w-full rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/50 text-sm font-black text-emerald-800">+ Add Unplanned Stop / Expense to Day {day.dayNumber}</button>
            </section>
          );
        })}
          </>
        )}
        </div>
      </div>
      <ImportTripModal open={importOpen} onClose={() => setImportOpen(false)} onLoad={loadImported} />
      <AddStopModal open={addDay !== null} dayNumber={addDay || 1} onClose={() => setAddDay(null)} onAdd={addCustom} />
      <AnalyticsModal open={analyticsOpen} trip={trip} tracking={tracking} onClose={() => setAnalyticsOpen(false)} />
    </main>
  );
}
