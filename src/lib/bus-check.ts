// Bus inspection (appendix "bus-check"): stored shape, merging and what an inspector link may see.
// Shared by the appendix page, the inspector page and the server. Keep free of Firebase imports.

export const CHECK_ITEMS = [
  "אישור על היעדר רישום עבירות מין החתום מין חברת ההסעה או באופן אישי",
  "אישור קצין בטיחות בתעבורה בתוקף",
  "ותק רישיון הנהיגה של הנהג לנהיגה באוטובוס של שנתיים לפחות",
  "ציוד עזרה ראשונה, כולל אלונקה",
  "מים לשתייה, כ-60 ליטר",
  "מיקרופון תקין",
  "חגורות המותקנות בכל מושב באוטובוס",
  "ביצוע בדיקת תאי המטען ופנים האוטובוס על ידי נהג האוטובוס",
];

export type CheckVal = "ok" | "fail" | "";

/** Who is checking the bus: `by` is a user id, or an inspector's device id. */
export type BusClaim = { by: string; name: string; at: number };

/** Fields an inspector link may fill in. The rest (bus number, class, date...) belongs to the trip owner. */
const INSPECTOR_TEXT_FIELDS = [
  "driverName", "driverPhone", "companyName", "companyPhone", "licenseNum",
  "inspectorName", "inspectorRole", "inspectorPhone",
] as const;

type InspectorText = Record<(typeof INSPECTOR_TEXT_FIELDS)[number], string>;

export type BusEntry = InspectorText & {
  id: string;
  order: number;
  busNum: string;
  area: string;
  gradeClass: string;
  date: string;
  busAge: CheckVal;
  checks: CheckVal[];
  signature: string;
  claim: BusClaim | null;
};

/** A change to one bus. Checks are keyed by item index so two people can mark different items. */
export type BusPatch = Partial<Omit<BusEntry, "id" | "checks">> & { checks?: Record<string, CheckVal> };

export type InspectorPatch = Partial<InspectorText> & { busAge?: CheckVal; checks?: Record<string, CheckVal> };

export function emptyBus(id: string, order: number, busNum: string): BusEntry {
  return {
    id, order, busNum,
    area: "", gradeClass: "", date: "",
    driverName: "", driverPhone: "",
    companyName: "", companyPhone: "", licenseNum: "", busAge: "",
    checks: Array(CHECK_ITEMS.length).fill(""),
    inspectorName: "", inspectorRole: "", inspectorPhone: "",
    signature: "",
    claim: null,
  };
}

// ─── Stored shape ─────────────────────────────────────────────────────────────
// Current: { items: { [busId]: { order, ...fields, checks: { "0": "ok" } } } }, so a write can
// touch one field of one bus. Older documents hold everything in one array: { buses: [...] }.

type Raw = Record<string, unknown> | null | undefined;

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** True when the document still uses the array and must be converted by the next write. */
export function isLegacyBusCheck(raw: Raw): boolean {
  return !isRecord(raw?.items) && Array.isArray(raw?.buses);
}

function toEntry(id: string, order: number, data: Record<string, unknown>): BusEntry {
  const checks = (data.checks ?? {}) as Record<string, CheckVal>; // indexing works for the old array too
  return {
    ...emptyBus(id, order, ""),
    ...(data as Partial<BusEntry>),
    id, order,
    checks: CHECK_ITEMS.map((_, i) => checks[i] ?? ""),
  };
}

export function parseBusCheck(raw: Raw): BusEntry[] {
  if (isRecord(raw?.items)) {
    return Object.entries(raw.items)
      // Without an order it's the remainder of a late change to a bus that was already removed.
      .filter((e): e is [string, Record<string, unknown>] => isRecord(e[1]) && typeof e[1].order === "number")
      .map(([id, data]) => toEntry(id, data.order as number, data))
      .sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
  }
  if (!Array.isArray(raw?.buses)) return [];
  return (raw.buses as Record<string, unknown>[]).map((data, i) => toEntry(String(data.id ?? `bus-${i}`), i, data));
}

export function toStoredBus({ id: _id, checks, ...fields }: BusEntry): Record<string, unknown> {
  void _id;
  return { ...fields, checks: Object.fromEntries(checks.map((v, i) => [i, v])) };
}

// ─── Changes ──────────────────────────────────────────────────────────────────

export function applyPatch(bus: BusEntry, patch: BusPatch | undefined): BusEntry {
  if (!patch) return bus;
  return { ...bus, ...patch, checks: bus.checks.map((v, i) => patch.checks?.[i] ?? v) };
}

export function mergePatch<T extends { checks?: Record<string, CheckVal> }>(first: T | undefined, next: T): T {
  const checks = first?.checks || next.checks ? { checks: { ...first?.checks, ...next.checks } } : {};
  return { ...first, ...next, ...checks };
}

/** What is left of `patch` once `sent` was saved: only values that changed in the meantime. */
export function subtractPatch(patch: InspectorPatch, sent: InspectorPatch): InspectorPatch {
  const { checks, ...fields } = patch;
  const left = Object.fromEntries(
    Object.entries(fields).filter(([k, v]) => sent[k as keyof InspectorPatch] !== v)
  ) as InspectorPatch;
  const checksLeft = Object.entries(checks ?? {}).filter(([i, v]) => sent.checks?.[i] !== v);
  return checksLeft.length ? { ...left, checks: Object.fromEntries(checksLeft) } : left;
}

export function failedCount(bus: Pick<BusEntry, "checks" | "busAge">): number {
  return [...bus.checks, bus.busAge].filter((v) => v === "fail").length;
}

export function unmarkedCount(bus: Pick<BusEntry, "checks" | "busAge">): number {
  return [...bus.checks, bus.busAge].filter((v) => v === "").length;
}

// ─── Inspector link ───────────────────────────────────────────────────────────

export type BusView = Omit<BusEntry, "signature" | "claim" | "order"> & {
  signed: boolean;
  claimedBy: string | null; // name of whoever is checking, or checked, the bus
  mine: boolean;            // claimed by the device that asked
};

export type BusCheckView = { tripName: string; schoolName: string; expiresAt: string; buses: BusView[] };

/** One change sent by an inspector. A bus that is free becomes claimed by the sender. */
export type BusCheckUpdate = {
  busId: string;
  device: string;
  name: string;
  patch?: InspectorPatch;
  signature?: string;
  takeover?: boolean; // claim it even though someone else did
  reopen?: boolean;   // remove my signature to correct the form
  release?: boolean;  // opened by mistake: give it back untouched
};

export type BusCheckError = "invalid" | "expired" | "removed" | "signed" | "taken" | "bad-request" | "server";

export function toBusView({ signature, claim, order: _order, ...bus }: BusEntry, device: string | null): BusView {
  void _order;
  return { ...bus, signed: !!signature, claimedBy: claim?.name ?? null, mine: !!claim && claim.by === device };
}

const MAX_TEXT = 100;
const MAX_SIGNATURE = 300_000;

function isCheckVal(v: unknown): v is CheckVal {
  return v === "ok" || v === "fail" || v === "";
}

/** Validates a request body. Returns null when anything in it is unknown or out of bounds. */
export function parseBusCheckUpdate(body: unknown): BusCheckUpdate | null {
  if (!isRecord(body)) return null;
  const { busId, device, name, patch = {}, signature } = body;
  if (typeof busId !== "string" || !busId || busId.length > 64) return null;
  if (typeof device !== "string" || !/^[\w-]{10,64}$/.test(device)) return null;
  if (typeof name !== "string" || !name.trim() || name.length > MAX_TEXT) return null;
  if (!isRecord(patch)) return null;

  const clean: InspectorPatch = {};
  for (const [key, value] of Object.entries(patch)) {
    if (key === "busAge") {
      if (!isCheckVal(value)) return null;
      clean.busAge = value;
    } else if (key === "checks") {
      if (!isRecord(value)) return null;
      const entries = Object.entries(value);
      if (!entries.every(([i, v]) => /^\d{1,2}$/.test(i) && Number(i) < CHECK_ITEMS.length && isCheckVal(v))) return null;
      // Merging an empty map into Firestore would erase the saved checks.
      if (entries.length) clean.checks = value as Record<string, CheckVal>;
    } else {
      const field = INSPECTOR_TEXT_FIELDS.find((f) => f === key);
      if (!field || typeof value !== "string" || value.length > MAX_TEXT) return null;
      clean[field] = value;
    }
  }

  if (signature !== undefined && (
    typeof signature !== "string" || signature.length > MAX_SIGNATURE ||
    !/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(signature)
  )) return null;

  return {
    busId, device, name: name.trim(), patch: clean,
    ...(signature ? { signature } : {}),
    takeover: body.takeover === true,
    reopen: body.reopen === true,
    release: body.release === true,
  };
}

/** The change to store for an inspector's update, or why it can't be accepted. */
export function resolveUpdate(bus: BusEntry | undefined, update: BusCheckUpdate, now: number): BusPatch | BusCheckError {
  if (!bus) return "removed";
  const mine = bus.claim?.by === update.device;

  if (update.release) {
    if (!mine || bus.signature) return {}; // nothing of this device's to give back
    return { claim: null, inspectorName: "", inspectorRole: "", inspectorPhone: "" };
  }
  // A repeated signature from the same device is a retry whose first answer got lost.
  if (bus.signature && !(mine && (update.reopen || update.signature))) return "signed";
  if (bus.claim && !mine && !update.takeover) return "taken";

  return {
    ...update.patch,
    ...(mine ? {} : { claim: { by: update.device, name: update.name, at: now } }),
    ...(update.signature ? { signature: update.signature } : update.reopen ? { signature: "" } : {}),
  };
}
