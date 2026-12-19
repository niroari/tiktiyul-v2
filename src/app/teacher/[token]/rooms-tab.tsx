"use client";

import type { TripViewData, ViewRoom } from "@/lib/trip-view";
import { Empty, fullName, Warning } from "./shared";

function RoomCard({ room, data }: { room: ViewRoom; data: TripViewData }) {
  const count = room.studentIds.length + room.others.length;
  return (
    <li className="bg-card border border-border rounded-xl p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-lg font-bold">חדר {room.number || "ללא מספר"}</h3>
        <span className="text-sm text-muted-foreground tabular-nums">
          {room.capacity !== undefined ? `${count} מתוך ${room.capacity}` : `${count} תלמידים`}
        </span>
      </div>
      {count === 0 ? (
        <p className="text-sm text-muted-foreground mt-2">החדר ריק</p>
      ) : (
        <ul className="mt-2 space-y-1">
          {room.studentIds.map((id) => <li key={id}>{fullName(data.students[id])}</li>)}
          {room.others.map((o) => (
            <li key={`${o.name}|${o.class}`} className="text-muted-foreground">{o.name} ({o.class})</li>
          ))}
        </ul>
      )}
      {room.notes && <p className="mt-3 pt-3 border-t border-border text-sm">{room.notes}</p>}
    </li>
  );
}

export function RoomsTab({ data }: { data: TripViewData }) {
  const unassigned = data.unassignedIds.map((id) => fullName(data.students[id]));
  if (data.rooms.length === 0) return <Empty>עוד לא שובצו חדרים לכיתה.</Empty>;

  return (
    <div className="space-y-5">
      {unassigned.length > 0 && <Warning>בלי חדר ({unassigned.length}): {unassigned.join(", ")}</Warning>}
      {(["male", "female"] as const).map((gender) => {
        const rooms = data.rooms.filter((r) => r.gender === gender);
        if (rooms.length === 0) return null;
        return (
          <section key={gender}>
            <h2 className="text-sm font-bold text-muted-foreground px-1 pb-2">
              {gender === "male" ? "בנים" : "בנות"} · {rooms.length === 1 ? "חדר אחד" : `${rooms.length} חדרים`}
            </h2>
            <ul className="grid gap-3 sm:grid-cols-2">
              {rooms.map((room) => <RoomCard key={room.id} room={room} data={data} />)}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
