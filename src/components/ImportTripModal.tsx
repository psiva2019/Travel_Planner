"use client";

import { useRef, useState } from "react";
import { Download, Upload, X } from "lucide-react";
import { parseTripContent, getBlankTemplates } from "@/lib/tripParser";
import type { TripConfig } from "@/types/trip";

interface Props {
  open: boolean;
  onClose: () => void;
  onLoad: (trip: TripConfig) => void;
}

export default function ImportTripModal({ open, onClose, onLoad }: Props) {
  const [tab, setTab] = useState<"upload" | "paste">("upload");
  const [raw, setRaw] = useState("");
  const [message, setMessage] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  if (!open) return null;

  function validate(content: string) {
    setRaw(content);
    try {
      parseTripContent(content);
      setMessage("Valid trip configuration");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Invalid trip configuration");
    }
  }

  async function handleFile(file?: File) {
    if (!file) return;
    const content = await file.text();
    validate(content);
  }

  function load() {
    try {
      onLoad(parseTripContent(raw));
      onClose();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Invalid trip configuration");
    }
  }

  function downloadTemplate(format: "yaml" | "json") {
    const templates = getBlankTemplates();
    const content = format === "yaml" ? templates.yaml : templates.json;
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `trip-template.${format}`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/50 p-0 sm:items-center sm:p-4" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-black text-slate-950">Import a trip</h2>
          <button onClick={onClose} className="rounded-full p-2 text-slate-500 hover:bg-slate-100"><X size={20} /></button>
        </div>
        <div className="mt-4 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
          <button onClick={() => setTab("upload")} className={`min-h-10 rounded-lg text-sm font-bold ${tab === "upload" ? "bg-white shadow" : "text-slate-500"}`}>Upload file</button>
          <button onClick={() => setTab("paste")} className={`min-h-10 rounded-lg text-sm font-bold ${tab === "paste" ? "bg-white shadow" : "text-slate-500"}`}>Paste YAML / JSON</button>
        </div>
        {tab === "upload" ? (
          <button onClick={() => inputRef.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void handleFile(event.dataTransfer.files[0]); }} className="mt-4 flex min-h-52 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-emerald-300 bg-emerald-50/40 text-emerald-800">
            <Upload size={32} />
            <span className="mt-3 font-bold">Choose or drop .yaml, .yml or .json</span>
            <input ref={inputRef} type="file" accept=".yaml,.yml,.json,application/json,text/yaml" className="hidden" onChange={(event) => void handleFile(event.target.files?.[0])} />
          </button>
        ) : (
          <textarea value={raw} onChange={(event) => validate(event.target.value)} placeholder="Paste YAML or JSON here..." className="mt-4 min-h-64 w-full rounded-2xl border border-slate-200 p-3 font-mono text-sm" />
        )}
        {message ? <p className={`mt-3 text-sm font-bold ${message.startsWith("Valid") ? "text-emerald-700" : "text-rose-600"}`}>{message}</p> : null}
        <div className="mt-5 flex flex-wrap gap-2">
          <button onClick={() => downloadTemplate("yaml")} className="action-button"><Download size={16} />Sample YAML</button>
          <button onClick={() => downloadTemplate("json")} className="action-button"><Download size={16} />Sample JSON</button>
          {tab === "paste" ? <button onClick={load} className="ml-auto rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white">Load Trip</button> : null}
        </div>
      </div>
    </div>
  );
}
