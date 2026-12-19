export type VavCrewMember = {
  role?: string;
  name: string;
  phone: string;
  note?: string;
};

export type VavExtraTeacher = {
  role?: string;
  name: string;
  phone: string;
  note?: string;
};

export type VavBus = {
  id?: string;
  classSelections?: string[];
  crew?: VavCrewMember[];
  extraTeachers?: VavExtraTeacher[];
};

export type VavSplitStudents = Record<string, Record<string, string[]>>;

export const SHORT_PARTS = ["א׳", "ב׳", "ג׳", "ד׳"];

/**
 * Extracts the primary list of buses from Appendix Vav data,
 * handling both the modern multi-day structure (`days`) and the legacy flat structure (`buses`).
 */
export function extractVavBuses(raw: Record<string, unknown> | null | undefined): VavBus[] {
  if (!raw) return [];

  // Modern structure: { days: [ { id, label, buses: [...] } ] }
  if (Array.isArray(raw.days) && raw.days.length > 0) {
    const days = raw.days as { buses?: VavBus[] }[];
    // Find the first day with buses configured, or fallback to the first day's buses
    const dayWithBuses = days.find((d) => Array.isArray(d.buses) && d.buses.length > 0);
    if (dayWithBuses?.buses) return dayWithBuses.buses;
    if (Array.isArray(days[0]?.buses)) return days[0].buses;
  }

  // Legacy structure: { buses: [...] }
  if (Array.isArray(raw.buses)) {
    return raw.buses as VavBus[];
  }

  return [];
}

/**
 * Formats class selections into a human-readable string, e.g. "ט׳1 (א׳), ט׳2".
 */
export function formatVavClassSelections(classSelections?: string[]): string {
  if (!classSelections) return "";
  return classSelections
    .filter(Boolean)
    .map((sel) => {
      if (!sel.includes("|")) return sel;
      const idx = sel.lastIndexOf("|");
      const cls = sel.slice(0, idx);
      const part = parseInt(sel.slice(idx + 1), 10);
      const partLabel = !isNaN(part) && SHORT_PARTS[part] ? ` (${SHORT_PARTS[part]})` : "";
      return `${cls}${partLabel}`;
    })
    .join(", ");
}

/**
 * Extracts the driver info from a Vav bus entry.
 * In Appendix Vav, CREW_ROLES = ["מורה אחראי/ת", "מורה נוסף", "נהג", "מאבטח/חובש", "מדריך"]
 * Driver is at index 2.
 */
export function getVavDriver(bus: VavBus): { name: string; phone: string } | null {
  if (!bus.crew || !Array.isArray(bus.crew)) return null;
  // Check index 2
  const driver = bus.crew[2];
  if (driver && (driver.name || driver.phone)) {
    return { name: driver.name || "", phone: driver.phone || "" };
  }
  // Fallback: check if any crew item has role === "נהג"
  const namedDriver = bus.crew.find((c) => c.role === "נהג");
  if (namedDriver && (namedDriver.name || namedDriver.phone)) {
    return { name: namedDriver.name || "", phone: namedDriver.phone || "" };
  }
  return null;
}

// ─── Control table (full editable structure, as stored in appendix "vav") ─────
// Shared by the appendix page and the teacher trip link. Keep free of Firebase imports.

export const CREW_ROLES = ["מורה אחראי/ת", "מורה נוסף", "נהג", "מאבטח/חובש", "מדריך"];
export const PART_LABELS = ["חלק א׳", "חלק ב׳", "חלק ג׳", "חלק ד׳"];

export function splitKey(cls: string, part: number) { return `${cls}|${part}`; }
export function isSplitSel(sel: string) { return sel.includes("|"); }
export function parseSplit(sel: string): [string, number] {
  const idx = sel.lastIndexOf("|");
  return [sel.slice(0, idx), parseInt(sel.slice(idx + 1))];
}
export function splitLabel(cls: string, part: number) { return `${cls} — ${PART_LABELS[part]}`; }

export type ControlCrewMember   = { name: string; phone: string; note?: string };
export type ControlExtraTeacher = { role: string; name: string; phone: string; note?: string };

export type ControlBus = {
  id: string;
  classSelections: string[];
  crew: ControlCrewMember[];
  extraTeachers: ControlExtraTeacher[];
};

export type ControlDay = {
  id: string;
  label: string;
  buses: ControlBus[];
  actual?: Record<string, string>;
  splits?: Record<string, string[]>;
  splitStudents?: Record<string, Record<string, string[]>>;
};

export type ControlData = {
  days:   ControlDay[];
  actual: Record<string, string>;
  splits: Record<string, string[]>;
  splitStudents?: Record<string, Record<string, string[]>>;
};

export const DRIVER_IDX = CREW_ROLES.indexOf("נהג");

export function calcEscorts(bus: ControlBus): number {
  const crewCount = (bus.crew ?? []).filter(
    (c, i) => i !== DRIVER_IDX && Boolean(c?.name?.trim() || c?.phone?.trim())
  ).length;
  const extraCount = (bus.extraTeachers ?? []).filter(
    (e) => e?.role !== "נהג" && Boolean(e?.name?.trim() || e?.phone?.trim())
  ).length;
  return crewCount + extraCount;
}

export function cloneSplits(raw: unknown): Record<string, string[]> {
  if (!raw || typeof raw !== "object") return {};
  const result: Record<string, string[]> = {};
  for (const [cls, arr] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(arr)) {
      result[cls] = arr.map((v) => String(v ?? ""));
    }
  }
  return result;
}

// Normalize splitStudents so that it stores objects with string keys { "0": [...], "1": [...] }
// avoiding Firestore's error on nested arrays (arrays inside arrays are disallowed by Firestore)
export function normalizeSplitStudents(raw: unknown): Record<string, Record<string, string[]>> {
  if (!raw || typeof raw !== "object") return {};
  const result: Record<string, Record<string, string[]>> = {};

  for (const [cls, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val) continue;
    result[cls] = {};

    if (Array.isArray(val)) {
      // Legacy array-of-arrays format
      val.forEach((arr, pi) => {
        if (Array.isArray(arr)) {
          result[cls][String(pi)] = arr.filter((x): x is string => typeof x === "string");
        }
      });
    } else if (typeof val === "object") {
      // Map format { "0": [...], "1": [...] }
      for (const [partIdxStr, arr] of Object.entries(val as Record<string, unknown>)) {
        if (Array.isArray(arr)) {
          result[cls][partIdxStr] = arr.filter((x): x is string => typeof x === "string");
        }
      }
    }
  }

  return result;
}

// Migrate legacy flat `buses` array and top-level `splits` to per-day structure
export function migrateData(raw: Record<string, unknown>): ControlData {
  const fallbackSplits = cloneSplits(raw.splits);
  const fallbackSplitStudents = normalizeSplitStudents(raw.splitStudents);
  const fallbackActual = (raw.actual as Record<string, string>) ?? {};

  if (Array.isArray(raw.days) && raw.days.length > 0) {
    const days = (raw.days as ControlDay[]).map((d) => ({
      ...d,
      buses: (d.buses ?? []).map((b: ControlBus) => ({
        ...b,
        crew:            CREW_ROLES.map((_, ri) => b.crew?.[ri] ?? { name: "", phone: "" }),
        extraTeachers:   b.extraTeachers   ?? [],
        classSelections: b.classSelections ?? ["", "", "", ""],
      })),
      actual: d.actual ? { ...d.actual } : { ...fallbackActual },
      splits: d.splits ? cloneSplits(d.splits) : cloneSplits(fallbackSplits),
      splitStudents: d.splitStudents
        ? normalizeSplitStudents(d.splitStudents)
        : normalizeSplitStudents(fallbackSplitStudents),
    }));

    return {
      days,
      actual: days[0]?.actual ?? fallbackActual,
      splits: days[0]?.splits ?? fallbackSplits,
      splitStudents: days[0]?.splitStudents ?? fallbackSplitStudents,
    };
  }

  // Legacy: flat buses array → wrap in יום 1
  const legacyBuses = Array.isArray(raw.buses)
    ? (raw.buses as ControlBus[]).map((b) => ({
        ...b,
        crew:            b.crew            ?? CREW_ROLES.map(() => ({ name: "", phone: "" })),
        extraTeachers:   b.extraTeachers   ?? [],
        classSelections: b.classSelections ?? ["", "", "", ""],
      }))
    : [];

  return {
    days: [
      {
        id: crypto.randomUUID(),
        label: "יום 1",
        buses: legacyBuses,
        actual: { ...fallbackActual },
        splits: cloneSplits(fallbackSplits),
        splitStudents: normalizeSplitStudents(fallbackSplitStudents),
      },
    ],
    actual: fallbackActual,
    splits: fallbackSplits,
    splitStudents: fallbackSplitStudents,
  };
}

type NamedStudent = { id: string; class: string; firstName: string; lastName: string };

export function byHebrewName(a: { firstName?: string; lastName?: string }, b: { firstName?: string; lastName?: string }) {
  const l = (a.lastName || "").localeCompare(b.lastName || "", "he");
  return l !== 0 ? l : (a.firstName || "").localeCompare(b.firstName || "", "he");
}

/** Students riding a bus — whole classes and split-class parts — grouped in selection order, sorted by name. */
export function busStudents<S extends NamedStudent>(
  bus: ControlBus,
  splitStudents: Record<string, Record<string, string[]>>,
  goingStudents: S[]
): { student: S; groupLabel: string }[] {
  const result: { student: S; groupLabel: string }[] = [];
  const seen = new Set<string>();

  bus.classSelections.filter(Boolean).forEach((sel) => {
    let group: S[];
    let groupLabel = sel;
    if (isSplitSel(sel)) {
      const [cls, part] = parseSplit(sel);
      groupLabel = splitLabel(cls, part);
      group = (splitStudents[cls]?.[String(part)] ?? [])
        .map((id) => goingStudents.find((s) => s.id === id))
        .filter((s): s is S => Boolean(s));
    } else {
      group = goingStudents.filter((s) => s.class === sel);
    }
    group.sort(byHebrewName).forEach((student) => {
      if (seen.has(student.id)) return;
      seen.add(student.id);
      result.push({ student, groupLabel });
    });
  });

  return result;
}

/** Planned passenger count: full classes by roster size, split parts by the number typed in the table. */
export function countBusStudents(
  bus: ControlBus,
  splits: Record<string, string[]>,
  plannedByClass: Record<string, number>
): number {
  return bus.classSelections.filter(Boolean).reduce((sum, sel) => {
    if (isSplitSel(sel)) {
      const [cls, part] = parseSplit(sel);
      return sum + (parseInt(splits[cls]?.[part] ?? "0") || 0);
    }
    return sum + (plannedByClass[sel] ?? 0);
  }, 0);
}

export function getBusCrewMembers(bus: ControlBus): { role: string; name: string; phone: string; note: string }[] {
  const list: { role: string; name: string; phone: string; note: string }[] = [];
  CREW_ROLES.forEach((role, ri) => {
    const c = bus.crew?.[ri];
    const name = (c?.name ?? "").trim();
    const phone = (c?.phone ?? "").trim();
    const note = (c?.note ?? "").trim();
    if (name || phone || note) {
      list.push({ role, name: name || "—", phone, note });
    }
  });
  (bus.extraTeachers ?? []).forEach((et) => {
    const name = (et.name ?? "").trim();
    const phone = (et.phone ?? "").trim();
    const note = (et.note ?? "").trim();
    if (name || phone || note) {
      list.push({ role: (et.role ?? "מלווה נוסף").trim(), name: name || "—", phone, note });
    }
  });
  return list;
}

// ─── Guides (shared with the walking groups table on the staff page) ──────────

const GUIDE_ROLE = "מדריך";
export const GUIDE_IDX = CREW_ROLES.indexOf(GUIDE_ROLE);

export function normalizeName(name: string | undefined): string {
  return (name ?? "").trim().replace(/\s+/g, " ");
}

/** Every guide named in the control table, on any day and bus, once per name. */
export function extractVavGuides(raw: Record<string, unknown> | null): { name: string; phone: string }[] {
  if (!raw) return [];
  const byName = new Map<string, { name: string; phone: string }>();
  for (const day of migrateData(raw).days) {
    for (const bus of day.buses) {
      const people = [
        bus.crew[GUIDE_IDX],
        ...bus.extraTeachers.filter((e) => e.role?.trim().startsWith(GUIDE_ROLE)),
      ];
      for (const person of people) {
        const name = normalizeName(person?.name);
        if (!name) continue;
        const phone = (person?.phone ?? "").trim();
        const known = byName.get(name);
        if (!known) byName.set(name, { name, phone });
        else if (!known.phone) known.phone = phone;
      }
    }
  }
  return [...byName.values()];
}

/**
 * Puts each guide on a bus that carries one of their classes, on every day.
 * Never replaces anyone: a taken guide row gets an extra crew line instead,
 * and a guide already listed on a day is left where they are.
 */
export function placeGuidesOnBuses(
  days: ControlDay[],
  guides: { name: string; phone: string; classes: string[] }[]
): { days: ControlDay[]; added: number } {
  let added = 0;
  const nextDays = days.map((day) => {
    const buses = [...day.buses];
    const listed = new Set(
      buses.flatMap((b) => [...b.crew, ...b.extraTeachers].map((p) => normalizeName(p?.name)))
    );
    const rowIsFree = (b: ControlBus) =>
      !b.crew[GUIDE_IDX]?.name?.trim() && !b.crew[GUIDE_IDX]?.phone?.trim();

    for (const guide of guides) {
      const name = normalizeName(guide.name);
      if (!name || listed.has(name)) continue;
      const matching = buses.filter((b) =>
        b.classSelections.some((sel) => guide.classes.includes(isSplitSel(sel) ? parseSplit(sel)[0] : sel))
      );
      const bus = matching.find(rowIsFree) ?? matching[0];
      if (!bus) continue;

      buses[buses.indexOf(bus)] = rowIsFree(bus)
        ? { ...bus, crew: bus.crew.map((c, i) => (i === GUIDE_IDX ? { ...c, name, phone: guide.phone } : c)) }
        : {
            ...bus,
            extraTeachers: [...bus.extraTeachers, { role: GUIDE_ROLE, name, phone: guide.phone, note: "" }],
          };
      listed.add(name);
      added++;
    }
    return { ...day, buses };
  });
  return { days: nextDays, added };
}
