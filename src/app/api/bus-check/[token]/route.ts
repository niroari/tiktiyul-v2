import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import {
  applyPatch, isLegacyBusCheck, parseBusCheck, parseBusCheckUpdate, resolveUpdate, toBusView, toStoredBus,
  type BusCheckError, type BusCheckView, type BusEntry,
} from "@/lib/bus-check";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { jsonNoStore } from "@/lib/server/trip-auth";
import { teacherLinkExpiry } from "@/lib/trip-view";
import type { Trip } from "@/lib/types";

type Ctx = { params: Promise<{ token: string }> };

const STATUS: Record<BusCheckError, number> = {
  invalid: 404, expired: 410, removed: 409, signed: 409, taken: 409, "bad-request": 400, server: 500,
};

function fail(error: BusCheckError) {
  return jsonNoStore({ error }, STATUS[error]);
}

/** The trip behind a link. The token is the credential and reaches this one form only. */
async function openLink(token: string) {
  // Firestore doc IDs can't contain slashes; tokens are always UUIDs.
  if (!/^[\w-]{10,64}$/.test(token)) return "invalid";
  const db = getAdminDb();
  const link = (await db.collection("busCheckTokens").doc(token).get()).data();
  if (!link) return "invalid";
  const tripRef = db.collection("trips").doc(link.tripId);
  const trip = (await tripRef.get()).data() as Partial<Trip> | undefined;
  if (!trip) return "invalid";
  const expiresAt = teacherLinkExpiry(trip.endDate, link.createdAt.toDate());
  if (expiresAt < new Date()) return "expired";
  return { trip, expiresAt, formRef: tripRef.collection("appendices").doc("bus-check") };
}

function toView(trip: Partial<Trip>, expiresAt: Date, buses: BusEntry[], device: string | null): BusCheckView {
  return {
    tripName: trip.name ?? "",
    schoolName: trip.schoolName ?? "",
    expiresAt: expiresAt.toISOString(),
    buses: buses.map((b) => toBusView(b, device)),
  };
}

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const link = await openLink((await params).token);
    if (typeof link === "string") return fail(link);
    const raw = (await link.formRef.get()).data();
    return jsonNoStore(toView(link.trip, link.expiresAt, parseBusCheck(raw), req.headers.get("x-device")));
  } catch (err) {
    console.error("bus-check GET error:", err);
    return fail("server");
  }
}

/** Saves one inspector's change to one bus and returns the up-to-date list. */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  try {
    const link = await openLink((await params).token);
    if (typeof link === "string") return fail(link);
    const update = parseBusCheckUpdate(await req.json().catch(() => null));
    if (!update) return fail("bad-request");

    const result = await getAdminDb().runTransaction(async (tx) => {
      const raw = (await tx.get(link.formRef)).data();
      const buses = parseBusCheck(raw);
      const patch = resolveUpdate(buses.find((b) => b.id === update.busId), update, Date.now());
      if (typeof patch === "string") return patch;

      const updated = buses.map((b) => (b.id === update.busId ? applyPatch(b, patch) : b));
      if (Object.keys(patch).length > 0) {
        const legacy = isLegacyBusCheck(raw);
        tx.set(link.formRef, {
          items: legacy
            ? Object.fromEntries(updated.map((b) => [b.id, toStoredBus(b)]))
            : { [update.busId]: patch },
          ...(legacy ? { buses: FieldValue.delete() } : {}),
          savedAt: FieldValue.serverTimestamp(),
        }, { merge: true });
      }
      return updated;
    });
    if (typeof result === "string") return fail(result);
    return jsonNoStore(toView(link.trip, link.expiresAt, result, update.device));
  } catch (err) {
    console.error("bus-check PATCH error:", err);
    return fail("server");
  }
}
