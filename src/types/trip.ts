export type VisitStatus = "planned" | "visited" | "skipped";

export type ExpenseCategory =
  | "Stay"
  | "Transport"
  | "Food"
  | "Sightseeing"
  | "Tickets & Entry"
  | "Shopping"
  | "Activity"
  | "Other";

export type PaymentMode = "UPI" | "Card" | "Cash" | "Pre-booked" | "Other";

export interface TripLocation {
  name: string;
  address?: string;
  mapsUrl?: string;
  lat?: number;
  lng?: number;
}

export interface TripInstance {
  id: string;
  time?: string;
  title: string;
  category: ExpenseCategory;
  location: TripLocation;
  image?: string;
  plannedCost: number;
  notes?: string;
  isCustom?: boolean;
}

export interface TripDay {
  dayNumber: number;
  date?: string;
  title: string;
  baseLocation?: string;
  dressCode?: string;
  instances: TripInstance[];
}

export interface TripConfig {
  id: string;
  title: string;
  subtitle?: string;
  startDate?: string;
  endDate?: string;
  travelers?: number;
  budget?: number;
  currency: {
    code: string;
    symbol: string;
  };
  days: TripDay[];
}

export interface SubExpense {
  id: string;
  label: string;
  amount: number;
  category: ExpenseCategory;
  paymentMode: PaymentMode;
}

export interface InstanceTrackingState {
  status: VisitStatus;
  visitedAt?: string;
  plannedCostOverride?: number;
  directActualCost?: number;
  paymentMode: PaymentMode;
  subExpenses: SubExpense[];
  userNotes: string;
  photos?: string[];
  packingItems?: PackingItem[];
}

export interface PackingItem {
  id: string;
  name: string;
  category: "Dress" | "Documents" | "Table" | "Electronics" | "Toiletries" | "Tickets" | "Food" | "Other";
  quantity: number;
  required: boolean;
  packed: boolean;
}

export interface TripTrackingState {
  tripId: string;
  instances: Record<string, InstanceTrackingState>;
  customInstancesByDay: Record<number, TripInstance[]>;
  overallPackingItems?: PackingItem[];
  updatedAt: string;
}
