export interface TripPhotoRecord {
  id: string;
  tripId: string;
  dayNumber: number;
  stopId: string;
  stopTitle: string;
  fileName: string;
  mimeType: string;
  takenAt: string;
  blob: Blob;
  dressCode?: string;
  locationName?: string;
}

const DB_NAME = "travel-planner-media";
const STORE_NAME = "photos";

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        database.createObjectStore(STORE_NAME, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveTripPhoto(record: Omit<TripPhotoRecord, "id" | "takenAt">): Promise<TripPhotoRecord> {
  const database = await openDatabase();
  const saved: TripPhotoRecord = {
    ...record,
    id: `photo-${Date.now()}-${crypto.randomUUID()}`,
    takenAt: new Date().toISOString(),
  };
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).put(saved);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
  return saved;
}

export async function listTripPhotos(tripId: string): Promise<TripPhotoRecord[]> {
  const database = await openDatabase();
  const records = await new Promise<TripPhotoRecord[]>((resolve, reject) => {
    const request = database.transaction(STORE_NAME, "readonly").objectStore(STORE_NAME).getAll();
    request.onsuccess = () => resolve(request.result as TripPhotoRecord[]);
    request.onerror = () => reject(request.error);
  });
  database.close();
  return records
    .filter((record) => record.tripId === tripId)
    .sort((a, b) => b.takenAt.localeCompare(a.takenAt));
}

export async function deleteTripPhoto(photoId: string): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    transaction.objectStore(STORE_NAME).delete(photoId);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
  database.close();
}
