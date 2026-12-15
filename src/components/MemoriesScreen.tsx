"use client";

import { useEffect, useMemo, useState } from "react";
import { Camera, Trash2, X } from "lucide-react";
import { deleteTripPhoto, listTripPhotos, type TripPhotoRecord } from "@/lib/tripPhotos";

interface Props {
  tripId: string;
  onClose: () => void;
}

export default function MemoriesScreen({ tripId, onClose }: Props) {
  const [photos, setPhotos] = useState<TripPhotoRecord[]>([]);
  const [dayFilter, setDayFilter] = useState<number | "all">("all");
  const [selected, setSelected] = useState<TripPhotoRecord | null>(null);
  const [selectedUrl, setSelectedUrl] = useState<string | null>(null);

  useEffect(() => {
    void listTripPhotos(tripId).then(setPhotos);
  }, [tripId]);

  useEffect(() => {
    if (!selected) {
      setSelectedUrl(null);
      return;
    }
    const url = URL.createObjectURL(selected.blob);
    setSelectedUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [selected]);

  const visible = useMemo(
    () => photos.filter((photo) => dayFilter === "all" || photo.dayNumber === dayFilter),
    [photos, dayFilter]
  );
  const days = Array.from(new Set(photos.map((photo) => photo.dayNumber))).sort((a, b) => a - b);

  async function removePhoto(photo: TripPhotoRecord) {
    await deleteTripPhoto(photo.id);
    setPhotos((current) => current.filter((item) => item.id !== photo.id));
    if (selected?.id === photo.id) setSelected(null);
  }

  return (
    <section className="memories-screen">
      <div className="memories-toolbar">
        <div>
          <p>Trip memories</p>
          <h1>Photos</h1>
        </div>
        <div className="screen-toolbar-actions">
          <span>{photos.length} saved</span>
          <button type="button" aria-label="Close Memories" onClick={onClose}>
            <X size={18} /> Close
          </button>
        </div>
      </div>

      {photos.length ? (
        <div className="memories-filters">
          <button className={dayFilter === "all" ? "active" : ""} onClick={() => setDayFilter("all")}>All days</button>
          {days.map((day) => (
            <button key={day} className={dayFilter === day ? "active" : ""} onClick={() => setDayFilter(day)}>Day {day}</button>
          ))}
        </div>
      ) : null}

      {visible.length ? (
        <div className="memories-grid">
          {visible.map((photo) => {
            const url = URL.createObjectURL(photo.blob);
            return (
              <article key={photo.id} className="memory-card">
                <button type="button" className="memory-image" onClick={() => setSelected(photo)}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={url} alt={photo.stopTitle} onLoad={(event) => URL.revokeObjectURL(url)} />
                </button>
                <div className="memory-meta">
                  <span>Day {photo.dayNumber}</span>
                  <strong>{photo.stopTitle}</strong>
                  {photo.dressCode ? <p>👗 {photo.dressCode}</p> : null}
                  {photo.locationName ? <p>{photo.locationName}</p> : null}
                  <time>{new Date(photo.takenAt).toLocaleString()}</time>
                </div>
                <button type="button" className="memory-delete" aria-label="Delete photo" onClick={() => void removePhoto(photo)}>
                  <Trash2 size={15} />
                </button>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="memories-empty">
          <Camera size={32} />
          <h2>No trip photos yet</h2>
          <p>Open a stop and tap “Add photos” or use the camera to save a memory.</p>
        </div>
      )}

      {selected && selectedUrl ? (
        <div className="memory-lightbox" role="dialog" aria-modal="true" onClick={() => setSelected(null)}>
          <button type="button" aria-label="Close photo" onClick={() => setSelected(null)}>
            <X size={22} />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={selectedUrl} alt={selected.stopTitle} onClick={(event) => event.stopPropagation()} />
          <div onClick={(event) => event.stopPropagation()}>
            <strong>{selected.stopTitle}</strong>
            <span>Day {selected.dayNumber} · {new Date(selected.takenAt).toLocaleString()}</span>
            {selected.dressCode ? <p>👗 {selected.dressCode}</p> : null}
            {selected.locationName ? <p>{selected.locationName}</p> : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
