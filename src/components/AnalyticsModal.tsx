"use client";

import { X } from "lucide-react";
import type { ExpenseCategory, PaymentMode, TripConfig, TripTrackingState } from "@/types/trip";

interface Props {
  open: boolean;
  trip: TripConfig;
  tracking: TripTrackingState;
  onClose: () => void;
}

const categories: ExpenseCategory[] = ["Stay","Transport","Food","Sightseeing","Tickets & Entry","Shopping","Activity","Other"];
const payments: PaymentMode[] = ["UPI","Card","Cash","Pre-booked","Other"];

export default function AnalyticsModal({ open, trip, tracking, onClose }: Props) {
  if (!open) return null;
  const instances = trip.days.flatMap((day) => [
    ...day.instances.map((instance) => ({ day, instance })),
    ...(tracking.customInstancesByDay[day.dayNumber] || []).map((instance) => ({ day, instance })),
  ]);
  const totalActual = instances.reduce((sum, { instance }) => {
    const state = tracking.instances[instance.id];
    if (!state) return sum;
    const lineItems = state.subExpenses.reduce((line, item) => line + item.amount, 0);
    return sum + (state.directActualCost || 0) + lineItems;
  }, 0);
  const fmt = (amount: number) => `${trip.currency.symbol}${amount.toLocaleString()}`;

  const dayRows = trip.days.map((day) => {
    const items = [
      ...day.instances,
      ...(tracking.customInstancesByDay[day.dayNumber] || []),
    ];
    const planned = items.reduce((sum, instance) => sum + (tracking.instances[instance.id]?.plannedCostOverride ?? instance.plannedCost), 0);
    const actual = items.reduce((sum, instance) => {
      const state = tracking.instances[instance.id];
      if (!state) return sum;
      const lineItems = state.subExpenses.reduce((line, item) => line + item.amount, 0);
      return sum + (state.directActualCost || 0) + lineItems;
    }, 0);
    return { day, planned, actual };
  });

  const categoryTotals = categories.map((category) => ({
    category,
    amount: instances.reduce((sum, { instance }) => {
      if (instance.category !== category) return sum;
      const state = tracking.instances[instance.id];
      if (!state) return sum;
      const lineItems = state.subExpenses.reduce((line, item) => line + item.amount, 0);
      return sum + (state.directActualCost || 0) + lineItems;
    }, 0),
  }));

  const paymentTotals = payments.map((paymentMode) => ({
    paymentMode,
    amount: instances.reduce((sum, { instance }) => {
      const state = tracking.instances[instance.id];
      if (!state) return sum;
      const direct = state.paymentMode === paymentMode ? state.directActualCost || 0 : 0;
      const lineItems = state.subExpenses
        .filter((item) => item.paymentMode === paymentMode)
        .reduce((line, item) => line + item.amount, 0);
      return sum + direct + lineItems;
    }, 0),
  }));

  function breakdown(title: string, rows: { label: string; amount: number }[]) {
    return (
      <section className="mt-5">
        <h3 className="font-black text-slate-900">{title}</h3>
        <div className="mt-3 space-y-3">
          {rows.map((row) => {
            const percent = totalActual ? (row.amount / totalActual) * 100 : 0;
            return (
              <div key={row.label}>
                <div className="mb-1 flex justify-between text-xs font-bold"><span>{row.label}</span><span>{fmt(row.amount)} · {percent.toFixed(0)}%</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-500" style={{ width: `${Math.min(percent, 100)}%` }} /></div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between"><div><p className="text-xs font-bold uppercase tracking-widest text-emerald-700">Analytics</p><h2 className="text-xl font-black">{trip.title}</h2></div><button onClick={onClose} className="rounded-full p-2 text-slate-500"><X size={20} /></button></div>
        <section className="mt-5">
          <h3 className="font-black">Day-by-day comparison</h3>
          <div className="mt-3 space-y-3">
            {dayRows.map(({ day, planned, actual }) => {
              const max = Math.max(planned, actual, 1);
              return (
                <div key={day.dayNumber}>
                  <div className="mb-1 flex justify-between text-xs font-bold"><span>Day {day.dayNumber}</span><span>{fmt(actual)} / {fmt(planned)}</span></div>
                  <div className="space-y-1">
                    <div className="h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-slate-400" style={{ width: `${(planned / max) * 100}%` }} /></div>
                    <div className="h-2 rounded-full bg-slate-100"><div className={`h-full rounded-full ${actual > planned ? "bg-rose-500" : "bg-emerald-500"}`} style={{ width: `${(actual / max) * 100}%` }} /></div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
        {breakdown("Spend by category", categoryTotals.map((item) => ({ label: item.category, amount: item.amount })))}
        {breakdown("Spend by payment mode", paymentTotals.map((item) => ({ label: item.paymentMode, amount: item.amount })))}
      </div>
    </div>
  );
}
