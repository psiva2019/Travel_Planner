import type { TripConfig, TripTrackingState } from "@/types/trip";

export const TRIP_REGISTRY_KEY = "trip_tracker_registry";
export const tripConfigKey = (tripId: string) => `trip_tracker_config_${tripId}`;
export const tripStateKey = (tripId: string) => `trip_tracker_state_${tripId}`;

export function loadTripRegistry(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const value = JSON.parse(window.localStorage.getItem(TRIP_REGISTRY_KEY) || "[]");
    return Array.isArray(value) ? value.filter((id) => typeof id === "string") : [];
  } catch {
    return [];
  }
}

export function saveTripRegistry(ids: string[]): void {
  if (typeof window !== "undefined") {
    window.localStorage.setItem(TRIP_REGISTRY_KEY, JSON.stringify([...new Set(ids)]));
  }
}

export function loadTripConfig(tripId: string): TripConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(tripConfigKey(tripId));
    return raw ? (JSON.parse(raw) as TripConfig) : null;
  } catch {
    return null;
  }
}

export function saveTripConfig(trip: TripConfig): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(tripConfigKey(trip.id), JSON.stringify(trip));
  const registry = loadTripRegistry();
  if (!registry.includes(trip.id)) saveTripRegistry([...registry, trip.id]);
}

export function createBlankTrackingState(trip: TripConfig): TripTrackingState {
  return {
    tripId: trip.id,
    instances: {},
    customInstancesByDay: {},
    overallPackingItems: [],
    updatedAt: new Date().toISOString(),
  };
}

export function loadTripTrackingState(trip: TripConfig): TripTrackingState {
  if (typeof window === "undefined") return createBlankTrackingState(trip);
  try {
    const raw = window.localStorage.getItem(tripStateKey(trip.id));
    if (raw) return JSON.parse(raw) as TripTrackingState;
  } catch {
    // A malformed saved state is recoverable by rebuilding the baseline.
  }
  return createBlankTrackingState(trip);
}

export function saveTripTrackingState(state: TripTrackingState): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(tripStateKey(state.tripId), JSON.stringify(state));
    } catch (error) {
      console.warn("Could not save trip progress locally.", error);
    }
  }
}

export function resetTripTrackingState(trip: TripConfig): TripTrackingState {
  const state = createBlankTrackingState(trip);
  saveTripTrackingState(state);
  return state;
}

export function deleteImportedTrip(tripId: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(tripConfigKey(tripId));
  window.localStorage.removeItem(tripStateKey(tripId));
  saveTripRegistry(loadTripRegistry().filter((id) => id !== tripId));
}
