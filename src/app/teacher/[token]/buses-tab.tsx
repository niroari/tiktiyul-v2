"use client";

import { useState } from "react";
import type { TripViewData, ViewBus, ViewDay } from "@/lib/trip-view";
import { CallLink, currentTripDay, DayPicker, Empty } from "./shared";

function BusCard({ bus }: { bus: ViewBus }) {
  return (
    <li className={`bg-card rounded-xl border-2 overflow-hidden ${bus.mine ? "border-primary" : "border-border"}`}>
      <div className="px-4 py-3 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-lg font-bold">אוטובוס {bus.number}{bus.mine && <span className="text-sm text-primary"> · הכיתה שלי</span>}</h3>
          <p className="text-sm text-muted-foreground">{bus.classes.join(", ") || "לא שובצו כיתות"}</p>
        </div>
        <div className="text-left flex-shrink-0">
          <p className="text-lg font-bold tabular-nums">{bus.studentCount + bus.escortCount}</p>
          <p className="text-xs text-muted-foreground">{bus.studentCount} תלמידים, {bus.escortCount} מלווים</p>
        </div>
      </div>
      {bus.crew.length > 0 && (
        <ul className="border-t border-border divide-y divide-border">
          {bus.crew.map((c, i) => (
            <li key={i} className="ps-4 pe-2 py-1 min-h-12 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-medium">{c.name}</p>
                <p className="text-xs text-muted-foreground">{[c.role, c.note].filter(Boolean).join(" · ")}</p>
              </div>
              {c.phone && <CallLink phone={c.phone} name={c.name} showNumber />}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function ClassCounts({ day, className }: { day: ViewDay; className: string }) {
  return (
    <section>
      <h2 className="text-sm font-bold text-muted-foreground px-1 pb-2">תלמידים לפי כיתה</h2>
      <table className="w-full bg-card border border-border rounded-xl border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" className="text-right font-medium px-4 py-2">כיתה</th>
            <th scope="col" className="font-medium px-4 py-2">מתוכנן</th>
            <th scope="col" className="font-medium px-4 py-2">בפועל</th>
          </tr>
        </thead>
        <tbody>
          {day.classes.map((c) => (
            <tr key={c.name} className={c.name === className ? "font-bold" : ""}>
              <td className="px-4 py-2 border-t border-border">{c.name}</td>
              <td className="px-4 py-2 border-t border-border text-center tabular-nums">{c.planned}</td>
              <td className="px-4 py-2 border-t border-border text-center tabular-nums">{c.actual ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function BusesTab({ data }: { data: TripViewData }) {
  const [selected, setSelected] = useState(() => currentTripDay(data));
  const index = Math.min(selected, data.days.length);
  const day = data.days[index - 1];
  if (!day || data.days.every((d) => d.buses.length === 0)) return <Empty>טבלת השליטה עוד לא מולאה.</Empty>;

  return (
    <div className="space-y-5">
      <DayPicker days={data.days.map((d, i) => ({ value: i + 1, label: d.label || `יום ${i + 1}` }))} value={index} onChange={setSelected} />
      {day.buses.length === 0 ? (
        <Empty>לא הוגדרו אוטובוסים ליום הזה.</Empty>
      ) : (
        <ul className="space-y-3">
          {[...day.buses].sort((a, b) => Number(b.mine) - Number(a.mine) || a.number - b.number)
            .map((bus) => <BusCard key={bus.id} bus={bus} />)}
        </ul>
      )}
      {day.classes.length > 0 && <ClassCounts day={day} className={data.class} />}
    </div>
  );
}
