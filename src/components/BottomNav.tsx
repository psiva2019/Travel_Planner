"use client";

import {
  Activity,
  BarChart3,
  Clock,
  Settings,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import type { TabId } from "@/lib/schemas";

interface BottomNavProps {
  activeTab: TabId;
  onSelect: (tab: TabId) => void;
  pendingCount?: number;
}

const NAV_ITEMS: Array<{
  id: TabId;
  label: string;
  Icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: "market", label: "Market", Icon: BarChart3 },
  { id: "predict", label: "Predict", Icon: Sparkles },
  { id: "technical", label: "Technical", Icon: Activity },
  { id: "assess", label: "Assess", Icon: ShieldCheck },
  { id: "history", label: "History", Icon: Clock },
  { id: "settings", label: "Settings", Icon: Settings },
];

export function BottomNav({
  activeTab,
  onSelect,
  pendingCount = 0,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 inset-x-0 z-40 border-t border-slate-800/90 bg-[#0b101b]/95 backdrop-blur-md pb-safe"
    >
      <div className="mx-auto grid max-w-lg grid-cols-6">
        {NAV_ITEMS.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelect(id)}
              aria-current={active ? "page" : undefined}
              className={`relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                active
                  ? "text-emerald-400"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="truncate leading-tight">{label}</span>
              {id === "history" && pendingCount > 0 && (
                <span
                  aria-label={`${pendingCount} pending predictions`}
                  className="absolute top-1.5 right-2.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500/20 px-1 text-[10px] font-semibold text-amber-300"
                >
                  {pendingCount > 9 ? "9+" : pendingCount}
                </span>
              )}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-3 h-0.5 rounded-full bg-emerald-400"
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
