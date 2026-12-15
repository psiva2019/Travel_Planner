import { load, dump } from "js-yaml";
import {
  ExpenseCategory,
  TripConfig,
  TripTrackingState,
  TripInstance,
  TripDay,
} from "@/types/trip";

const categories: ExpenseCategory[] = [
  "Stay",
  "Transport",
  "Food",
  "Sightseeing",
  "Tickets & Entry",
  "Shopping",
  "Activity",
  "Other",
];

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "trip";
}

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function finiteNumber(value: unknown, fallback = 0): number {
  const result = typeof value === "number" ? value : Number(value);
  return Number.isFinite(result) ? result : fallback;
}

function normalizeCategory(value: unknown): ExpenseCategory {
  return categories.includes(value as ExpenseCategory)
    ? (value as ExpenseCategory)
    : "Other";
}

export function parseTripContent(rawContent: string): TripConfig {
  if (!rawContent.trim()) throw new Error("The trip file is empty.");
  let parsed: unknown;
  try {
    parsed = rawContent.trim().startsWith("{")
      ? JSON.parse(rawContent)
      : load(rawContent);
  } catch (error) {
    throw new Error(
      `Could not parse trip: ${error instanceof Error ? error.message : "Invalid YAML or JSON"}`
    );
  }

  const root = asObject(parsed);
  if (!root.title || typeof root.title !== "string") {
    throw new Error('Trip title is required.');
  }
  if (!Array.isArray(root.days)) {
    throw new Error('The trip must contain a "days" array.');
  }

  const currencyRaw = asObject(root.currency);
  const currency = {
    code: typeof currencyRaw.code === "string" ? currencyRaw.code : "INR",
    symbol: typeof currencyRaw.symbol === "string" ? currencyRaw.symbol : "₹",
  };

  const days: TripDay[] = root.days.map((rawDay, dayIndex) => {
    const day = asObject(rawDay);
    if (!Array.isArray(day.instances)) {
      throw new Error(`Day ${dayIndex + 1} must contain an "instances" array.`);
    }
    const dayNumber = finiteNumber(day.dayNumber, dayIndex + 1);
    const instances: TripInstance[] = day.instances.map((rawInstance, instanceIndex) => {
      const instance = asObject(rawInstance);
      if (!instance.title || typeof instance.title !== "string") {
        throw new Error(`Day ${dayNumber}, stop ${instanceIndex + 1} needs a title.`);
      }
      const locationRaw = asObject(instance.location);
      const name =
        typeof locationRaw.name === "string"
          ? locationRaw.name
          : typeof instance.location === "string"
            ? String(instance.location)
            : "Location";
      let mapsUrl =
        typeof locationRaw.mapsUrl === "string" ? locationRaw.mapsUrl : undefined;
      if (!mapsUrl && finiteNumber(locationRaw.lat, NaN) && finiteNumber(locationRaw.lng, NaN)) {
        mapsUrl = `https://www.google.com/maps/search/?api=1&query=${locationRaw.lat},${locationRaw.lng}`;
      }
      if (!mapsUrl) {
        mapsUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(name)}`;
      }
      return {
        id: typeof instance.id === "string" ? instance.id : `d${dayNumber}-inst-${instanceIndex}`,
        time: typeof instance.time === "string" ? instance.time : undefined,
        title: instance.title,
        category: normalizeCategory(instance.category),
        location: {
          name,
          address: typeof locationRaw.address === "string" ? locationRaw.address : undefined,
          mapsUrl,
          lat: typeof locationRaw.lat === "number" ? locationRaw.lat : undefined,
          lng: typeof locationRaw.lng === "number" ? locationRaw.lng : undefined,
        },
        image: typeof instance.image === "string" ? instance.image : undefined,
        plannedCost: finiteNumber(instance.plannedCost),
        notes: typeof instance.notes === "string" ? instance.notes : undefined,
        isCustom: instance.isCustom === true,
      };
    });
    return {
      dayNumber,
      date: typeof day.date === "string" ? day.date : undefined,
      title: typeof day.title === "string" ? day.title : `Day ${dayNumber}`,
      baseLocation:
        typeof day.baseLocation === "string" ? day.baseLocation : undefined,
      dressCode:
        typeof day.dressCode === "string" ? day.dressCode : undefined,
      instances,
    };
  });

  return {
    id: typeof root.id === "string" ? root.id : slugify(root.title),
    title: root.title,
    subtitle: typeof root.subtitle === "string" ? root.subtitle : undefined,
    startDate: typeof root.startDate === "string" ? root.startDate : undefined,
    endDate: typeof root.endDate === "string" ? root.endDate : undefined,
    travelers: finiteNumber(root.travelers, 1),
    budget: finiteNumber(root.budget, 0) || undefined,
    currency,
    days,
  };
}

function allInstances(trip: TripConfig, tracking: TripTrackingState) {
  return trip.days.flatMap((day) =>
    [...day.instances, ...(tracking.customInstancesByDay[day.dayNumber] || [])].map(
      (instance) => ({ day, instance })
    )
  );
}

export function exportTripToJson(trip: TripConfig, tracking: TripTrackingState): string {
  const merged = structuredClone(trip);
  for (const day of merged.days) {
    day.instances = [
      ...day.instances,
      ...(tracking.customInstancesByDay[day.dayNumber] || []),
    ].map((instance) => {
      const state = tracking.instances[instance.id];
      return {
        ...instance,
        plannedCost: state?.plannedCostOverride ?? instance.plannedCost,
        notes: state?.userNotes || instance.notes,
      };
    });
  }
  return JSON.stringify(
    {
      ...merged,
      tracking: {
        status: tracking.instances,
        customInstancesByDay: tracking.customInstancesByDay,
        updatedAt: tracking.updatedAt,
      },
    },
    null,
    2
  );
}

export function exportTripToYaml(trip: TripConfig, tracking: TripTrackingState): string {
  return dump(JSON.parse(exportTripToJson(trip, tracking)), {
    lineWidth: -1,
    noRefs: true,
  });
}

function csvCell(value: unknown): string {
  const text = String(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

export function exportExpensesToCsv(trip: TripConfig, tracking: TripTrackingState): string {
  const rows: string[] = [
    [
      "Day",
      "Date",
      "Time",
      "Instance Title",
      "Location",
      "Category",
      "Visit Status",
      "Checked-In At",
      "Payment Mode",
      "Planned Cost",
      "Actual Cost",
      "Variance",
      "Notes",
    ]
      .map(csvCell)
      .join(","),
  ];
  for (const { day, instance } of allInstances(trip, tracking)) {
    const state = tracking.instances[instance.id];
    const planned = state?.plannedCostOverride ?? instance.plannedCost;
    const actual =
      state?.subExpenses?.length
        ? state.subExpenses.reduce((sum, expense) => sum + expense.amount, 0)
        : state?.directActualCost ?? 0;
    rows.push(
      [
        day.dayNumber,
        day.date,
        instance.time,
        instance.title,
        instance.location.name,
        instance.category,
        state?.status || "planned",
        state?.visitedAt,
        state?.paymentMode || "Other",
        planned,
        actual,
        actual - planned,
        state?.userNotes || instance.notes,
      ]
        .map(csvCell)
        .join(",")
    );
  }
  return rows.join("\n");
}

export function getBlankTemplates(): { yaml: string; json: string } {
  const sample = {
    id: "my-trip",
    title: "My Trip",
    subtitle: "A memorable getaway",
    startDate: "2026-12-18",
    endDate: "2026-12-20",
    travelers: 2,
    currency: { code: "INR", symbol: "₹" },
    days: [
      {
        dayNumber: 1,
        date: "2026-12-18",
        title: "Day 1 - Arrival",
        baseLocation: "City Center",
        dressCode: "Comfortable travel clothes",
        instances: [
          {
            id: "d1-inst-0",
            time: "09:00",
            title: "Hotel Check-in",
            category: "Stay",
            location: {
              name: "Example Hotel",
              address: "1 Main Road",
              mapsUrl: "https://www.google.com/maps/search/?api=1&query=Example+Hotel",
            },
            image: "https://images.unsplash.com/photo-1566073771259-6a8506099945",
            plannedCost: 3000,
            notes: "Check-in notes",
          },
        ],
      },
    ],
  };
  return {
    yaml: `# Trip configuration - remove or change any optional field\n${dump(sample, { lineWidth: -1, noRefs: true })}`,
    json: JSON.stringify(sample, null, 2),
  };
}
