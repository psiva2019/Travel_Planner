"use client";

import { useEffect, useRef, useState } from "react";
import { Camera, ExternalLink, MapPin, Plus, Trash2, X, ChevronDown, ChevronUp } from "lucide-react";
import { deleteTripPhoto, listTripPhotos, saveTripPhoto } from "@/lib/tripPhotos";
import type {
  ExpenseCategory,
  InstanceTrackingState,
  PaymentMode,
  TripInstance,
  TripConfig,
  SubExpense,
} from "@/types/trip";

interface Props {
  trip: TripConfig;
  instance: TripInstance;
  dressCode?: string;
  dayNumber: number;
  state: InstanceTrackingState;
  onChange: (state: InstanceTrackingState) => void;
  onDeleteCustom?: () => void;
}

const categoryStyles: Record<ExpenseCategory, string> = {
  Stay: "bg-violet-100 text-violet-800",
  Transport: "bg-sky-100 text-sky-800",
  Food: "bg-orange-100 text-orange-800",
  Sightseeing: "bg-emerald-100 text-emerald-800",
  "Tickets & Entry": "bg-amber-100 text-amber-800",
  Shopping: "bg-fuchsia-100 text-fuchsia-800",
  Activity: "bg-teal-100 text-teal-800",
  Other: "bg-slate-100 text-slate-700",
};

function PhotoThumbnail({ photoId, tripId, label }: { photoId: string; tripId: string; label: string }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let activeUrl: string | null = null;
    void listTripPhotos(tripId).then((photos) => {
      const photo = photos.find((item) => item.id === photoId);
      if (!photo) return;
      activeUrl = URL.createObjectURL(photo.blob);
      setUrl(activeUrl);
    });
    return () => {
      if (activeUrl) URL.revokeObjectURL(activeUrl);
    };
  }, [photoId, tripId]);

  if (!url) return <div className="aspect-square rounded-lg border border-slate-700 bg-slate-900" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={url} alt={label} className="aspect-square h-full w-full object-cover" />
  );
}

export default function InstanceCard({ trip, instance, dressCode, dayNumber, state, onChange, onDeleteCustom }: Props) {
  const [imageFailed, setImageFailed] = useState(false);
  const [lightbox, setLightbox] = useState(false);
  const [expensesOpen, setExpensesOpen] = useState(state.subExpenses.length > 0);
  const [editPlanned, setEditPlanned] = useState(false);
  const [photoUploading, setPhotoUploading] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const nativeCaptureRef = useRef<HTMLInputElement>(null);
  const [additionalAmount, setAdditionalAmount] = useState("");
  const lineItemTotal = state.subExpenses.reduce((sum, item) => sum + item.amount, 0);
  const actual = (state.directActualCost || 0) + lineItemTotal;
  const planned = state.plannedCostOverride ?? instance.plannedCost;
  const mapsUrl =
    instance.location.mapsUrl ||
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(instance.location.name)}`;

  function setStatus(status: InstanceTrackingState["status"]) {
    onChange({
      ...state,
      status,
      visitedAt:
        status === "visited"
          ? state.visitedAt || new Date().toLocaleString()
          : state.visitedAt,
    });
  }

  function addExpense() {
    const expense: SubExpense = {
      id: `${instance.id}-${Date.now()}`,
      label: "Expense",
      amount: 0,
      category: instance.category,
      paymentMode: state.paymentMode,
    };
    onChange({ ...state, subExpenses: [...state.subExpenses, expense], directActualCost: undefined });
  }

  function updateExpense(id: string, patch: Partial<SubExpense>) {
    onChange({
      ...state,
      subExpenses: state.subExpenses.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    });
  }

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setPhotoUploading(true);
    const photoIds: string[] = [];
    for (const file of Array.from(files).slice(0, 12)) {
      if (!file.type.startsWith("image/")) continue;
      const saved = await saveTripPhoto({
        tripId: trip.id,
        dayNumber,
        stopId: instance.id,
        stopTitle: instance.title,
        fileName: file.name,
        mimeType: file.type,
        blob: file,
        dressCode,
        locationName: instance.location.address || instance.location.name,
      });
      photoIds.push(saved.id);
    }
    onChange({ ...state, photos: [...(state.photos || []), ...photoIds].slice(0, 12) });
    setPhotoUploading(false);
  }

  function stopCamera() {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    cameraStreamRef.current = null;
    setCameraOpen(false);
  }

  async function openCamera() {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      nativeCaptureRef.current?.click();
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" }, width: { ideal: 2560 }, height: { ideal: 1440 } },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          void videoRef.current.play();
        }
      });
    } catch {
      setCameraError("Camera permission was not available. Use the photo button to choose an image.");
      nativeCaptureRef.current?.click();
    }
  }

  async function captureCameraPhoto() {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;
    setPhotoUploading(true);
    const maxSize = 2560;
    const scale = Math.min(1, maxSize / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => (result ? resolve(result) : reject(new Error("Could not create photo"))),
        "image/jpeg",
        0.92
      );
    });
    const saved = await saveTripPhoto({
      tripId: trip.id,
      dayNumber,
      stopId: instance.id,
      stopTitle: instance.title,
      fileName: `camera-${savedPhotoName()}.jpg`,
      mimeType: "image/jpeg",
      blob,
      dressCode,
      locationName: instance.location.address || instance.location.name,
    });
    onChange({ ...state, photos: [...(state.photos || []), saved.id].slice(0, 12) });
    setPhotoUploading(false);
  }

  function savedPhotoName() {
    return new Date().toISOString().replace(/[:.]/g, "-");
  }

  useEffect(() => () => {
    cameraStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  function addCumulativeAmount() {
    const amount = Number(additionalAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const expense: SubExpense = {
      id: `${instance.id}-quick-${Date.now()}`,
      label: "Additional expense",
      amount,
      category: instance.category,
      paymentMode: state.paymentMode,
    };
    onChange({
      ...state,
      subExpenses: [...state.subExpenses, expense],
    });
    setAdditionalAmount("");
  }

  function subtractCumulativeAmount() {
    const amount = Number(additionalAmount);
    if (!Number.isFinite(amount) || amount <= 0) return;
    const expense: SubExpense = {
      id: `${instance.id}-adjustment-${Date.now()}`,
      label: "Cost correction",
      amount: -amount,
      category: instance.category,
      paymentMode: state.paymentMode,
    };
    onChange({
      ...state,
      subExpenses: [...state.subExpenses, expense],
    });
    setAdditionalAmount("");
  }

  return (
    <>
      <article className="stop-card overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        <button
          type="button"
          onClick={() => instance.image && !imageFailed && setLightbox(true)}
          className="stop-card-image relative block aspect-[16/9] w-full overflow-hidden bg-gradient-to-br from-teal-700 to-emerald-300"
          aria-label={`View ${instance.title}`}
        >
          {instance.image && !imageFailed ? (
            // A plain img supports local, remote, and data URI images supplied by YAML/JSON.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={instance.image}
              alt={instance.title}
              className="h-full w-full object-cover"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div className="flex h-full flex-col items-center justify-center text-white">
              <MapPin size={38} />
              <span className="mt-2 px-6 text-center text-lg font-black">{instance.location.name}</span>
            </div>
          )}
        </button>
        <div className="stop-card-body p-4">
          <div className="stop-card-badges flex flex-wrap items-center gap-2">
            {instance.time ? <span className="rounded-full bg-slate-900 px-2.5 py-1 text-xs font-bold text-white">{instance.time}</span> : null}
            <span className={`rounded-full px-2.5 py-1 text-xs font-bold ${categoryStyles[instance.category]}`}>{instance.category}</span>
            {instance.isCustom ? <span className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800">Custom stop</span> : null}
            {onDeleteCustom ? (
              <button onClick={onDeleteCustom} className="ml-auto rounded-full p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete custom stop"><Trash2 size={16} /></button>
            ) : null}
          </div>
          <h2 className="stop-card-title mt-3 text-xl font-black leading-tight text-slate-950">{instance.title}</h2>
          {dressCode ? (
            <p className="stop-card-dress-code mt-2 rounded-lg border border-emerald-700/40 bg-emerald-950/40 px-2 py-1 text-[11px] font-bold text-emerald-300">
              👗 {dressCode}
            </p>
          ) : null}
          <p className="stop-card-location mt-1 text-sm text-slate-600">{instance.location.address || instance.location.name}</p>
          <a href={mapsUrl} target="_blank" rel="noopener noreferrer" className="stop-card-map mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-50 px-3 text-sm font-bold text-emerald-800 hover:bg-emerald-100">
            <MapPin size={16} />Open in Maps <ExternalLink size={14} />
          </a>

          <div className="stop-card-status mt-4 grid grid-cols-3 overflow-hidden rounded-xl border border-slate-200">
            {(["planned", "visited", "skipped"] as const).map((status) => (
              <button
                key={status}
                onClick={() => setStatus(status)}
                className={`min-h-11 px-1 text-xs font-bold capitalize ${state.status === status ? (status === "visited" ? "bg-emerald-600 text-white" : status === "skipped" ? "bg-slate-700 text-white" : "bg-slate-900 text-white") : "bg-white text-slate-600"}`}
              >
                {status === "visited" ? "Visited ✅" : status}
              </button>
            ))}
          </div>
          {state.status === "visited" ? (
            <label className="stop-card-notes mt-3 block text-xs font-bold text-slate-600">
              Check-in time
              <input
                type="text"
                value={state.visitedAt || ""}
                onChange={(event) => onChange({ ...state, visitedAt: event.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
              />
            </label>
          ) : null}

          <label className="stop-card-notes mt-3 block text-xs font-bold text-slate-600">
            Notes & memories
            <textarea
              value={state.userNotes}
              onChange={(event) => onChange({ ...state, userNotes: event.target.value })}
              placeholder="Add memories or reminders..."
              className="mt-1 min-h-20 w-full resize-y rounded-xl border border-slate-200 px-3 py-2 text-sm font-normal"
            />
          </label>

          <div className="stop-card-photos mt-3">
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void openCamera()}
                className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-emerald-600/60 bg-emerald-950/30 px-2 text-xs font-bold text-emerald-300"
              >
                <Camera size={16} />
                Take photo
              </button>
              <label className="flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-600 bg-slate-900/60 px-2 text-xs font-bold text-slate-300">
                <Plus size={16} />
                {photoUploading ? "Saving..." : "Add photos"}
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(event) => void addPhotos(event.target.files)}
                />
              </label>
            </div>
            <input
              ref={nativeCaptureRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(event) => void addPhotos(event.target.files)}
            />
            {cameraError ? <p className="mt-2 text-[10px] font-bold text-amber-300">{cameraError}</p> : null}
            {(state.photos || []).length ? (
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {(state.photos || []).map((photo, index) => (
                  <div key={`${photo.slice(-32)}-${index}`} className="relative overflow-hidden rounded-lg border border-slate-700">
                    <PhotoThumbnail photoId={photo} tripId={trip.id} label={`Trip memory ${index + 1}`} />
                    <button
                      type="button"
                      aria-label="Remove photo"
                      onClick={() => {
                        void deleteTripPhoto(photo);
                        onChange({ ...state, photos: (state.photos || []).filter((_, photoIndex) => photoIndex !== index) });
                      }}
                      className="absolute right-1 top-1 flex h-6 w-6 items-center justify-center rounded-full bg-slate-950/85 text-white"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div className="stop-card-costs mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
            <div>
              <p className="text-xs font-bold text-slate-500">Planned cost</p>
              {editPlanned ? (
                <input
                  type="number"
                  min="0"
                  value={planned}
                  onChange={(event) => onChange({ ...state, plannedCostOverride: Number(event.target.value) })}
                  onBlur={() => setEditPlanned(false)}
                  autoFocus
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 font-bold"
                />
              ) : (
                <button onClick={() => setEditPlanned(true)} className="mt-1 text-lg font-black text-slate-900">
                  {trip.currency.symbol}{planned.toLocaleString()}
                </button>
              )}
            </div>
            <div>
              <p className="text-xs font-bold text-slate-500">Actual cost</p>
              <p className="mt-1 text-lg font-black text-slate-900">
                {trip.currency.symbol}{actual.toLocaleString()}
              </p>
              <div className="mt-1 flex items-center gap-1">
                <span className="font-bold">{trip.currency.symbol}</span>
                <input
                  type="number"
                  min="0"
                  aria-label={`Adjust actual cost for ${instance.title}`}
                  value={additionalAmount}
                  onChange={(event) => setAdditionalAmount(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") addCumulativeAmount();
                  }}
                  placeholder="Amount"
                  className="min-w-0 flex-1 rounded-xl border border-slate-200 px-2 py-2 font-bold"
                />
                <button
                  type="button"
                  aria-label={`Add amount to ${instance.title}`}
                  disabled={Number(additionalAmount) <= 0}
                  onClick={addCumulativeAmount}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white disabled:opacity-40"
                >
                  <Plus size={18} />
                </button>
                <button
                  type="button"
                  aria-label={`Subtract amount from ${instance.title}`}
                  disabled={Number(additionalAmount) <= 0}
                  onClick={subtractCumulativeAmount}
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-rose-600 text-white disabled:opacity-40"
                >
                  −
                </button>
              </div>
              {state.subExpenses.length ? (
                <p className="mt-1 text-[10px] font-bold text-slate-500">
                  {state.subExpenses.length} added · {trip.currency.symbol}{lineItemTotal.toLocaleString()}
                </p>
              ) : null}
            </div>
          </div>

          <label className="stop-card-payment mt-3 block text-xs font-bold text-slate-600">
            Payment mode
            <select
              value={state.paymentMode}
              onChange={(event) => onChange({ ...state, paymentMode: event.target.value as PaymentMode })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
            >
              {(["UPI", "Card", "Cash", "Pre-booked", "Other"] as PaymentMode[]).map((mode) => <option key={mode}>{mode}</option>)}
            </select>
          </label>

          <button onClick={() => setExpensesOpen((open) => !open)} className="stop-card-expenses mt-4 flex min-h-11 w-full items-center justify-between rounded-xl bg-slate-50 px-3 text-sm font-bold text-slate-700">
            Line-item expenses <span className="flex items-center gap-1">{state.subExpenses.length ? `${state.subExpenses.length} items` : "Add"}{expensesOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</span>
          </button>
          {expensesOpen ? (
            <div className="mt-2 space-y-2">
              {state.subExpenses.map((expense) => (
                <div key={expense.id} className="grid grid-cols-[1fr_90px] gap-2 rounded-xl border border-slate-200 p-2">
                  <input value={expense.label} onChange={(event) => updateExpense(expense.id, { label: event.target.value })} className="rounded-lg border border-slate-200 px-2 py-2 text-sm" placeholder="Label" />
                  <input type="number" min="0" value={expense.amount} onChange={(event) => updateExpense(expense.id, { amount: Number(event.target.value) })} className="rounded-lg border border-slate-200 px-2 py-2 text-sm" placeholder="Amount" />
                  <select value={expense.paymentMode} onChange={(event) => updateExpense(expense.id, { paymentMode: event.target.value as PaymentMode })} className="rounded-lg border border-slate-200 px-2 py-2 text-sm">
                    {(["UPI", "Card", "Cash", "Pre-booked", "Other"] as PaymentMode[]).map((mode) => <option key={mode}>{mode}</option>)}
                  </select>
                  <button onClick={() => onChange({ ...state, subExpenses: state.subExpenses.filter((item) => item.id !== expense.id) })} className="rounded-lg bg-rose-50 text-sm font-bold text-rose-600">Delete</button>
                </div>
              ))}
              <button onClick={addExpense} className="min-h-11 w-full rounded-xl border border-dashed border-emerald-300 text-sm font-bold text-emerald-700">+ Add Line Item</button>
            </div>
          ) : null}
        </div>
      </article>
      {lightbox ? (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/95 p-4" role="dialog" aria-modal="true" onClick={() => setLightbox(false)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={instance.image} alt={instance.title} className="max-h-[82vh] max-w-full rounded-2xl object-contain" />
          <div className="absolute bottom-6 left-4 right-4 text-center text-white"><p className="font-black">{instance.title}</p><p className="text-sm opacity-80">{instance.location.name}</p></div>
        </div>
      ) : null}
      {cameraOpen ? (
        <div className="camera-overlay" role="dialog" aria-modal="true">
          <button type="button" className="camera-close" aria-label="Close camera" onClick={stopCamera}>
            <X size={22} />
          </button>
          <video ref={videoRef} muted playsInline className="camera-preview" />
          <div className="camera-controls">
            <p>{instance.title}</p>
            <button
              type="button"
              aria-label="Capture photo"
              disabled={photoUploading}
              onClick={() => void captureCameraPhoto()}
              className="camera-shutter"
            >
              <span />
            </button>
          </div>
        </div>
      ) : null}
    </>
  );
}
