// Read-only trip data for a teacher's link: roll call, rooms and the control table.
// Keep this file free of Firebase imports — it runs on both client and server.

import { roomsForClass, type Room } from "@/lib/rooms";
import type { Student, Trip } from "@/lib/types";
import {
  busStudents,
  byHebrewName,
  calcEscorts,
  countBusStudents,
  getBusCrewMembers,
  isSplitSel,
  migrateData,
  parseSplit,
  splitLabel,
  type ControlBus,
  type ControlDay,
} from "@/lib/vav";

/** Phones are included only for the link's own class. */
export type ViewStudent = {
  id: string;
  firstName: string;
  lastName: string;
  class: string;
  gender: "male" | "female";
  phone?: string;
  days?: number[]; // trip days (1-based) the student takes part in; undefined = all
};

export type ViewBus = {
  id: string;
  number: number;
  classes: string[];
  crew: { role: string; name: string; phone: string; note: string }[];
  studentCount: number;
  escortCount: number;
  mine: boolean; // the link's class rides this bus
  // Only for `mine`:
  roster?: { label: string; studentIds: string[] }[];
  unnamedGroups?: string[]; // split parts with fewer names than the planned count
};

export type ViewDay = {
  label: string;
  buses: ViewBus[];
  classes: { name: string; planned: number; actual: number | null }[];
  notOnBus: string[]; // students of the class who appear on no bus this day
};

export type ViewRoom = {
  id: string;
  number: string;
  gender: "male" | "female";
  capacity?: number;
  notes?: string;
  studentIds: string[];
  others: { name: string; class: string }[];
};

/** Response of GET /api/trip-view/[token]. Also stored on the phone for offline use. */
export type TripViewData = {
  class: string;
  tripName: string;
  schoolName: string;
  startDate: string;
  dayCount: number;
  expiresAt: string; // ISO
  classStudentIds: string[];
  students: Record<string, ViewStudent>;
  rooms: ViewRoom[];
  unassignedIds: string[];
  days: ViewDay[]; // days of the control table, which may be fewer than dayCount
};

export type TeacherLink = { class: string; token: string };

const DAY_MS = 86_400_000;

/**
 * A link works until a week after the trip ends, or 60 days when no date is set.
 * It always gets at least a week, so a link made for a past trip is not born expired.
 */
export function teacherLinkExpiry(endDate: string | undefined, createdAt: Date): Date {
  const end = endDate ? new Date(endDate).getTime() : NaN;
  if (Number.isNaN(end)) return new Date(createdAt.getTime() + 60 * DAY_MS);
  return new Date(Math.max(end + 8 * DAY_MS, createdAt.getTime() + 7 * DAY_MS));
}

export function tripDayCount(startDate?: string, endDate?: string): number {
  if (!startDate || !endDate) return 1;
  const days = Math.round((new Date(endDate).getTime() - new Date(startDate).getTime()) / DAY_MS) + 1;
  return Number.isFinite(days) && days > 0 ? days : 1;
}

export function isOnTripDay(student: Pick<ViewStudent, "days">, day: number): boolean {
  return !student.days?.length || student.days.includes(day);
}

function buildBus(
  bus: ControlBus,
  index: number,
  day: ControlDay,
  className: string,
  going: Student[],
  plannedByClass: Record<string, number>
): ViewBus {
  const selections = bus.classSelections.filter(Boolean);
  const splits = day.splits ?? {};
  const mine = selections.some((sel) => (isSplitSel(sel) ? parseSplit(sel)[0] : sel) === className);
  const view: ViewBus = {
    id: bus.id || String(index),
    number: index + 1,
    classes: selections.map((sel) => (isSplitSel(sel) ? splitLabel(...parseSplit(sel)) : sel)),
    crew: getBusCrewMembers(bus),
    studentCount: countBusStudents(bus, splits, plannedByClass),
    escortCount: calcEscorts(bus),
    mine,
  };
  if (!mine) return view;

  const groups = new Map<string, string[]>();
  for (const { student, groupLabel } of busStudents(bus, day.splitStudents ?? {}, going)) {
    groups.set(groupLabel, [...(groups.get(groupLabel) ?? []), student.id]);
  }
  view.roster = [...groups].map(([label, studentIds]) => ({ label, studentIds }));
  view.unnamedGroups = selections.filter(isSplitSel).flatMap((sel) => {
    const [cls, part] = parseSplit(sel);
    const label = splitLabel(cls, part);
    const planned = parseInt(splits[cls]?.[part] ?? "0") || 0;
    const named = groups.get(label)?.length ?? 0;
    return named === 0 || named < planned ? [label] : [];
  });
  return view;
}

/** Picks exactly the fields a teacher may see. Anything not listed here never leaves the server. */
export function buildTripView({ trip, className, expiresAt, students, rooms, vav }: {
  trip: Partial<Trip>;
  className: string;
  expiresAt: Date;
  students: Student[];
  rooms: Room[];
  vav: Record<string, unknown> | undefined;
}): TripViewData {
  const going = students.filter((s) => s.isGoing).sort(byHebrewName);
  const byId = new Map(going.map((s) => [s.id, s]));
  const classStudents = going.filter((s) => s.class === className);
  const classIds = new Set(classStudents.map((s) => s.id));

  const plannedByClass: Record<string, number> = {};
  for (const s of going) plannedByClass[s.class] = (plannedByClass[s.class] ?? 0) + 1;

  const classNames = Object.keys(plannedByClass).sort((a, b) => a.localeCompare(b, "he"));

  const days: ViewDay[] = (vav ? migrateData(vav).days : []).map((day) => {
    const buses = day.buses.map((b, i) => buildBus(b, i, day, className, going, plannedByClass));
    const onBus = new Set(buses.flatMap((b) => b.roster ?? []).flatMap((g) => g.studentIds));
    return {
      label: day.label,
      buses,
      classes: classNames.map((name) => {
        const splitSum = (day.splits?.[name] ?? []).reduce((sum, v) => sum + (parseInt(v) || 0), 0);
        return { name, planned: plannedByClass[name], actual: parseInt(day.actual?.[name] ?? "") || splitSum || null };
      }),
      notOnBus: buses.length > 0 ? classStudents.filter((s) => !onBus.has(s.id)).map((s) => s.id) : [],
    };
  });

  const visibleIds = new Set([
    ...classIds,
    ...days.flatMap((d) => d.buses).flatMap((b) => b.roster ?? []).flatMap((g) => g.studentIds),
  ]);
  const visible: Record<string, ViewStudent> = {};
  for (const s of going) {
    if (!visibleIds.has(s.id)) continue;
    visible[s.id] = {
      id: s.id,
      firstName: s.firstName ?? "",
      lastName: s.lastName ?? "",
      class: s.class,
      gender: s.gender,
      ...(s.participationDays?.length ? { days: s.participationDays } : {}),
      ...(classIds.has(s.id) && s.phone ? { phone: s.phone } : {}),
    };
  }

  const roomed = new Set(rooms.flatMap((r) => r.studentIds));

  return {
    class: className,
    tripName: trip.name ?? "",
    schoolName: trip.schoolName ?? "",
    startDate: trip.startDate ?? "",
    dayCount: Math.max(tripDayCount(trip.startDate, trip.endDate), days.length),
    expiresAt: expiresAt.toISOString(),
    classStudentIds: classStudents.map((s) => s.id),
    students: visible,
    rooms: roomsForClass(rooms, className, classIds).map((r) => ({
      id: r.id,
      number: r.number,
      gender: r.gender,
      capacity: r.capacity,
      notes: r.notes,
      studentIds: classStudents.filter((s) => r.studentIds.includes(s.id)).map((s) => s.id),
      others: r.studentIds.flatMap((id) => {
        const s = byId.get(id);
        return s && !classIds.has(id) ? [{ name: `${s.lastName} ${s.firstName}`, class: s.class }] : [];
      }),
    })),
    unassignedIds: classStudents.filter((s) => !roomed.has(s.id)).map((s) => s.id),
    days,
  };
}
