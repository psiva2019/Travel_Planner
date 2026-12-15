"use client";

import { useState } from "react";
import { X } from "lucide-react";
import type { ExpenseCategory, PaymentMode, TripInstance } from "@/types/trip";

interface Props {
  open: boolean;
  dayNumber: number;
  onClose: () => void;
  onAdd: (instance: TripInstance, actualCost: number, paymentMode: PaymentMode, notes: string) => void;
}

export default function AddStopModal({ open, dayNumber, onClose, onAdd }: Props) {
  const [title, setTitle] = useState("");
  const [time, setTime] = useState("");
  const [category, setCategory] = useState<ExpenseCategory>("Other");
  const [locationName, setLocationName] = useState("");
  const [mapsUrl, setMapsUrl] = useState("");
  const [image, setImage] = useState("");
  const [plannedCost, setPlannedCost] = useState(0);
  const [actualCost, setActualCost] = useState(0);
  const [paymentMode, setPaymentMode] = useState<PaymentMode>("Cash");
  const [notes, setNotes] = useState("");
  if (!open) return null;

  function submit() {
    if (!title.trim()) return;
    onAdd({
      id: `custom-d${dayNumber}-${Date.now()}`,
      time: time || undefined,
      title: title.trim(),
      category,
      location: {
        name: locationName.trim() || title.trim(),
        mapsUrl: mapsUrl || undefined,
      },
      image: image || undefined,
      plannedCost,
      notes,
      isCustom: true,
    }, actualCost, paymentMode, notes);
    onClose();
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl">
        <div className="flex items-center justify-between"><h2 className="text-xl font-black">Add stop to Day {dayNumber}</h2><button onClick={onClose} className="rounded-full p-2"><X size={20} /></button></div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <label className="form-label sm:col-span-2">Title<input value={title} onChange={(e) => setTitle(e.target.value)} className="form-input" /></label>
          <label className="form-label">Time<input value={time} onChange={(e) => setTime(e.target.value)} className="form-input" placeholder="14:30" /></label>
          <label className="form-label">Category<select value={category} onChange={(e) => setCategory(e.target.value as ExpenseCategory)} className="form-input">{(["Stay","Transport","Food","Sightseeing","Tickets & Entry","Shopping","Activity","Other"] as ExpenseCategory[]).map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="form-label sm:col-span-2">Location name<input value={locationName} onChange={(e) => setLocationName(e.target.value)} className="form-input" /></label>
          <label className="form-label sm:col-span-2">Google Maps URL<input value={mapsUrl} onChange={(e) => setMapsUrl(e.target.value)} className="form-input" /></label>
          <label className="form-label sm:col-span-2">Image URL<input value={image} onChange={(e) => setImage(e.target.value)} className="form-input" /></label>
          <label className="form-label">Planned cost<input type="number" min="0" value={plannedCost} onChange={(e) => setPlannedCost(Number(e.target.value))} className="form-input" /></label>
          <label className="form-label">Actual cost<input type="number" min="0" value={actualCost} onChange={(e) => setActualCost(Number(e.target.value))} className="form-input" /></label>
          <label className="form-label sm:col-span-2">Payment mode<select value={paymentMode} onChange={(e) => setPaymentMode(e.target.value as PaymentMode)} className="form-input">{(["UPI","Card","Cash","Pre-booked","Other"] as PaymentMode[]).map((item) => <option key={item}>{item}</option>)}</select></label>
          <label className="form-label sm:col-span-2">Notes<textarea value={notes} onChange={(e) => setNotes(e.target.value)} className="form-input min-h-20" /></label>
        </div>
        <button onClick={submit} disabled={!title.trim()} className="mt-5 min-h-12 w-full rounded-xl bg-emerald-600 px-5 font-bold text-white disabled:opacity-40">Add Unplanned Stop</button>
      </div>
    </div>
  );
}
