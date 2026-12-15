"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import type {
  InstanceTrackingState,
  PackingItem,
  TripConfig,
  TripDay,
  TripInstance,
  TripTrackingState,
} from "@/types/trip";

interface Props {
  trip: TripConfig;
  tracking: TripTrackingState;
  onUpdate: (instanceId: string, state: InstanceTrackingState) => void;
  onOverallUpdate: (items: PackingItem[]) => void;
  onClose: () => void;
}

const categories: PackingItem["category"][] = [
  "Dress",
  "Documents",
  "Table",
  "Electronics",
  "Toiletries",
  "Tickets",
  "Food",
  "Other",
];

function overallDefaults(trip: TripConfig): PackingItem[] {
  const dressCodes = Array.from(new Set(trip.days.map((day) => day.dressCode).filter(Boolean))) as string[];
  return [
    { id: "overall-water", name: "Water bottles", category: "Other", quantity: 2, required: true, packed: false },
    { id: "overall-id", name: "Photo ID / Aadhaar / PAN", category: "Documents", quantity: 2, required: true, packed: false },
    { id: "overall-ticket", name: "Train tickets", category: "Tickets", quantity: 2, required: true, packed: false },
    { id: "overall-charger", name: "Phone chargers", category: "Electronics", quantity: 2, required: true, packed: false },
    { id: "overall-power", name: "Power bank", category: "Electronics", quantity: 1, required: true, packed: false },
    { id: "overall-meds", name: "Medicine / first-aid", category: "Toiletries", quantity: 1, required: true, packed: false },
    { id: "overall-cash", name: "Cash / cards", category: "Documents", quantity: 1, required: true, packed: false },
    { id: "overall-temple", name: "Temple clothes", category: "Dress", quantity: 2, required: true, packed: false },
    { id: "overall-beach", name: "Beach clothes / cover-up", category: "Dress", quantity: 2, required: false, packed: false },
    { id: "overall-casual", name: "Casual clothes for 6 days", category: "Dress", quantity: 6, required: true, packed: false },
    { id: "overall-towel", name: "Towels", category: "Table", quantity: 2, required: true, packed: false },
    { id: "overall-sunscreen", name: "Sunscreen / toiletries", category: "Toiletries", quantity: 1, required: true, packed: false },
    ...dressCodes.filter((code) => code.toLowerCase().includes("temple")).map((code, index) => ({
      id: `overall-dress-special-${index}`,
      name: `Special dress: ${code}`,
      category: "Dress" as const,
      quantity: 1,
      required: true,
      packed: false,
    })),
  ];
}

function defaultItems(day: TripDay, instance: TripInstance): PackingItem[] {
  const code = (day.dressCode || "").toLowerCase();
  const title = `${instance.title} ${instance.location.name}`.toLowerCase();
  const items: PackingItem[] = [
    { id: "water", name: "Water bottle", category: "Other", quantity: 2, required: true, packed: false },
    { id: "phone", name: "Phone charger", category: "Electronics", quantity: 1, required: true, packed: false },
    { id: "camera", name: "Camera / phone", category: "Electronics", quantity: 1, required: false, packed: false },
  ];

  if (code.includes("temple") || title.includes("temple") || title.includes("padmanabha")) {
    items.push(
      { id: "temple-dress", name: "Traditional temple dress", category: "Dress", quantity: 1, required: true, packed: false },
      { id: "temple-belt", name: "Belt / leather to leave outside", category: "Dress", quantity: 1, required: false, packed: false }
    );
  }
  if (code.includes("beach") || title.includes("beach") || title.includes("kovalam")) {
    items.push(
      { id: "cover-up", name: "Beach cover-up / modest clothing", category: "Dress", quantity: 1, required: true, packed: false },
      { id: "towel", name: "Beach towel", category: "Table", quantity: 1, required: false, packed: false },
      { id: "sunscreen", name: "Sunscreen", category: "Toiletries", quantity: 1, required: true, packed: false }
    );
  }
  if (title.includes("train") || title.includes("station") || instance.category === "Transport") {
    items.push(
      { id: "tickets", name: "Train / transit tickets", category: "Tickets", quantity: 1, required: true, packed: false },
      { id: "id", name: "Photo ID", category: "Documents", quantity: 1, required: true, packed: false }
    );
  }
  if (instance.category === "Tickets & Entry" || title.includes("museum") || title.includes("palace")) {
    items.push({ id: "entry", name: "Entry ticket / booking", category: "Tickets", quantity: 1, required: true, packed: false });
  }
  if (instance.category === "Food") {
    items.push({ id: "tissue", name: "Napkin / tissues", category: "Table", quantity: 1, required: false, packed: false });
  }
  return items;
}

export default function PreparationScreen({ trip, tracking, onUpdate, onOverallUpdate, onClose }: Props) {
  const entries = useMemo(
    () => trip.days.flatMap((day) => [
      ...day.instances.map((instance) => ({ day, instance })),
      ...(tracking.customInstancesByDay[day.dayNumber] || []).map((instance) => ({ day, instance })),
    ]),
    [trip, tracking.customInstancesByDay]
  );
  const [selectedId, setSelectedId] = useState(entries[0]?.instance.id || "");
  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<PackingItem["category"]>("Other");
  const [newQuantity, setNewQuantity] = useState("1");
  const [scope, setScope] = useState<"overall" | "instance">("overall");

  const overallItems = tracking.overallPackingItems?.length
    ? tracking.overallPackingItems
    : overallDefaults(trip);

  const selected = entries.find(({ instance }) => instance.id === selectedId);
  const state = selected
    ? tracking.instances[selected.instance.id] || {
        status: "planned" as const,
        paymentMode: "Other" as const,
        subExpenses: [],
        userNotes: "",
        packingItems: [],
      }
    : null;

  function items(): PackingItem[] {
    if (!selected || !state) return [];
    if (state.packingItems?.length) return state.packingItems;
    return defaultItems(selected.day, selected.instance);
  }

  function saveItems(next: PackingItem[]) {
    if (!selected || !state) return;
    onUpdate(selected.instance.id, { ...state, packingItems: next });
  }

  function initializeAndSave(next: PackingItem[]) {
    if (!selected || !state) return;
    saveItems(next);
  }

  function toggleItem(itemId: string) {
    const current = items();
    saveItems(current.map((item) => item.id === itemId ? { ...item, packed: !item.packed } : item));
  }

  function changeQuantity(itemId: string, quantity: number) {
    const current = items();
    saveItems(current.map((item) => item.id === itemId ? { ...item, quantity: Math.max(0, quantity) } : item));
  }

  function removeItem(itemId: string) {
    saveItems(items().filter((item) => item.id !== itemId));
  }

  function addItem() {
    const name = newName.trim();
    const quantity = Math.max(1, Number(newQuantity) || 1);
    if (!name) return;
    const next = [...items(), {
      id: `${selectedId}-item-${Date.now()}`,
      name,
      category: newCategory,
      quantity,
      required: true,
      packed: false,
    }];
    initializeAndSave(next);
    setNewName("");
    setNewQuantity("1");
  }

  function toggleOverallItem(itemId: string) {
    onOverallUpdate(overallItems.map((item) =>
      item.id === itemId ? { ...item, packed: !item.packed } : item
    ));
  }

  function changeOverallQuantity(itemId: string, quantity: number) {
    onOverallUpdate(overallItems.map((item) =>
      item.id === itemId ? { ...item, quantity: Math.max(0, quantity) } : item
    ));
  }

  function removeOverallItem(itemId: string) {
    onOverallUpdate(overallItems.filter((item) => item.id !== itemId));
  }

  function addOverallItem() {
    const name = newName.trim();
    const quantity = Math.max(1, Number(newQuantity) || 1);
    if (!name) return;
    onOverallUpdate([...overallItems, {
      id: `overall-${Date.now()}`,
      name,
      category: newCategory,
      quantity,
      required: true,
      packed: false,
    }]);
    setNewName("");
    setNewQuantity("1");
  }

  if (!selected || !state) {
    return (
      <section className="preparation-screen">
        <h1>Preparation & Packing</h1>
        <p>No instances are available.</p>
      </section>
    );
  }

  const currentItems = items();
  const packedCount = currentItems.filter((item) => item.packed).length;
  const progress = currentItems.length ? (packedCount / currentItems.length) * 100 : 0;
  const overallPackedCount = overallItems.filter((item) => item.packed).length;
  const overallProgress = overallItems.length ? (overallPackedCount / overallItems.length) * 100 : 0;

  return (
    <section className="preparation-screen">
      <div className="preparation-toolbar">
        <div>
          <p>Preparation checklist</p>
          <h1>Dress & Packing</h1>
        </div>
        <div className="preparation-progress">
          <strong>
            {scope === "overall"
              ? `${overallPackedCount}/${overallItems.length}`
              : `${packedCount}/${currentItems.length}`} packed
          </strong>
          <div><span style={{ width: `${scope === "overall" ? overallProgress : progress}%` }} /></div>
        </div>
        <button type="button" className="preparation-close" aria-label="Close Preparation" onClick={onClose}>
          <X size={18} /> Close
        </button>
      </div>

      <div className="preparation-scopes">
        <button type="button" className={scope === "overall" ? "active" : ""} onClick={() => setScope("overall")}>
          Overall 6 Days
        </button>
        <button type="button" className={scope === "instance" ? "active" : ""} onClick={() => setScope("instance")}>
          This Instance
        </button>
      </div>

      {scope === "overall" ? (
        <>
          <div className="preparation-dress">
            <span>Leave-from-home checklist</span>
            <strong>Check every dress, table item, bottle and document</strong>
          </div>
          <div className="packing-list">
            {overallItems.map((item) => (
              <article key={item.id} className={item.packed ? "packed" : ""}>
                <button
                  type="button"
                  aria-label={`${item.packed ? "Mark not packed" : "Mark packed"}: ${item.name}`}
                  className="packing-check"
                  onClick={() => toggleOverallItem(item.id)}
                >
                  {item.packed ? "✓" : ""}
                </button>
                <div className="packing-name">
                  <strong>{item.name}</strong>
                  <span>{item.category}{item.required ? " · Required" : " · Optional"}</span>
                </div>
                <div className="packing-stock">
                  <button type="button" aria-label={`Decrease ${item.name}`} onClick={() => changeOverallQuantity(item.id, item.quantity - 1)}>−</button>
                  <span>{item.quantity}</span>
                  <button type="button" aria-label={`Increase ${item.name}`} onClick={() => changeOverallQuantity(item.id, item.quantity + 1)}>+</button>
                </div>
                <button type="button" aria-label={`Remove ${item.name}`} className="packing-remove" onClick={() => removeOverallItem(item.id)}>
                  <Trash2 size={15} />
                </button>
              </article>
            ))}
          </div>
          <div className="packing-add">
            <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Add overall item" />
            <select value={newCategory} onChange={(event) => setNewCategory(event.target.value as PackingItem["category"])}>
              {categories.map((category) => <option key={category}>{category}</option>)}
            </select>
            <input type="number" min="1" value={newQuantity} onChange={(event) => setNewQuantity(event.target.value)} aria-label="Overall item quantity" />
            <button type="button" onClick={addOverallItem}><Plus size={16} /> Add</button>
          </div>
        </>
      ) : (
        <>

      <select
        aria-label="Select preparation instance"
        value={selectedId}
        onChange={(event) => setSelectedId(event.target.value)}
        className="preparation-instance-select"
      >
        {entries.map(({ day, instance }) => (
          <option key={instance.id} value={instance.id}>
            Day {day.dayNumber} · {instance.title}
          </option>
        ))}
      </select>

      {selected.day.dressCode ? (
        <div className="preparation-dress">
          <span>Dress code</span>
          <strong>👗 {selected.day.dressCode}</strong>
        </div>
      ) : null}

      <div className="packing-list">
        {currentItems.map((item) => (
          <article key={item.id} className={item.packed ? "packed" : ""}>
            <button
              type="button"
              aria-label={`${item.packed ? "Mark as not packed" : "Mark as packed"}: ${item.name}`}
              className="packing-check"
              onClick={() => toggleItem(item.id)}
            >
              {item.packed ? "✓" : ""}
            </button>
            <div className="packing-name">
              <strong>{item.name}</strong>
              <span>{item.category}{item.required ? " · Required" : " · Optional"}</span>
            </div>
            <div className="packing-stock">
              <button type="button" aria-label={`Decrease ${item.name}`} onClick={() => changeQuantity(item.id, item.quantity - 1)}>−</button>
              <span>{item.quantity}</span>
              <button type="button" aria-label={`Increase ${item.name}`} onClick={() => changeQuantity(item.id, item.quantity + 1)}>+</button>
            </div>
            <button type="button" aria-label={`Remove ${item.name}`} className="packing-remove" onClick={() => removeItem(item.id)}>
              <Trash2 size={15} />
            </button>
          </article>
        ))}
      </div>

      <div className="packing-add">
        <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Add item" />
        <select value={newCategory} onChange={(event) => setNewCategory(event.target.value as PackingItem["category"])}>
          {categories.map((category) => <option key={category}>{category}</option>)}
        </select>
        <input type="number" min="1" value={newQuantity} onChange={(event) => setNewQuantity(event.target.value)} aria-label="Item quantity" />
        <button type="button" onClick={addItem}><Plus size={16} /> Add</button>
      </div>
        </>
      )}
    </section>
  );
}
