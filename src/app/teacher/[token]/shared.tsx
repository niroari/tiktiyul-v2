"use client";

import { Phone } from "lucide-react";
import type { TripViewData, ViewStudent } from "@/lib/trip-view";

export function fullName(s: Pick<ViewStudent, "firstName" | "lastName">) {
  return `${s.lastName} ${s.firstName}`.trim();
}

/** "14:32" today, "3.5, 14:32" on other days. */
export function formatWhen(ms: number) {
  const date = new Date(ms);
  const time = date.toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit" });
  if (date.toDateString() === new Date().toDateString()) return time;
  return `${date.toLocaleDateString("he-IL", { day: "numeric", month: "numeric" })}, ${time}`;
}

/** Today's 1-based trip day, or the nearest one when the trip hasn't started or is over. */
export function currentTripDay(data: TripViewData): number {
  const [y, m, d] = data.startDate.split("-").map(Number);
  if (!y || !m || !d) return 1;
  const now = new Date();
  const passed = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - Date.UTC(y, m - 1, d)) / 86_400_000);
  return Math.min(Math.max(passed + 1, 1), data.dayCount);
}

export function CallLink({ phone, name, showNumber = false }: { phone: string; name: string; showNumber?: boolean }) {
  return (
    <a
      href={`tel:${phone.replace(/[^\d+*]/g, "")}`}
      aria-label={`חיוג אל ${name}`}
      className={`min-h-11 flex items-center justify-center gap-1.5 rounded-lg text-primary hover:bg-accent flex-shrink-0 ${showNumber ? "px-2" : "w-12"}`}
    >
      {showNumber && <span dir="ltr" className="text-sm tabular-nums">{phone}</span>}
      <Phone className="size-5" aria-hidden />
    </a>
  );
}

export function DayPicker({ days, value, onChange }: {
  days: { value: number; label: string }[];
  value: number;
  onChange: (day: number) => void;
}) {
  if (days.length < 2) return null;
  return (
    <div role="group" aria-label="בחירת יום" className="flex gap-2 overflow-x-auto">
      {days.map((day) => (
        <Choice key={day.value} selected={day.value === value} onClick={() => onChange(day.value)}>
          {day.label}
        </Choice>
      ))}
    </div>
  );
}

export function Choice({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`min-h-11 px-4 rounded-lg border text-sm whitespace-nowrap flex-shrink-0 ${
        selected ? "bg-primary border-primary text-primary-foreground font-bold" : "bg-card border-border text-foreground"
      }`}
    >
      {children}
    </button>
  );
}

export function Warning({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl px-4 py-3 text-sm leading-relaxed">
      {children}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="bg-card border border-border rounded-xl p-8 text-center text-sm text-muted-foreground">{children}</p>;
}
