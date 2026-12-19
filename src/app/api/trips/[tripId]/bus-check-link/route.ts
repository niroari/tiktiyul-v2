import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isLegacyBusCheck, parseBusCheck, toStoredBus } from "@/lib/bus-check";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { authorizeTripMember, fail, jsonNoStore } from "@/lib/server/trip-auth";
import { teacherLinkExpiry } from "@/lib/trip-view";

type Ctx = { params: Promise<{ tripId: string }> };

// Only the server touches this collection: Firestore rules don't mention it, so clients are denied.
function tokensOf(tripId: string) {
  return getAdminDb().collection("busCheckTokens").where("tripId", "==", tripId);
}

/** The trip's active inspector link, or null. */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { tripId } = await params;
    const trip = await authorizeTripMember(req, tripId);
    if (trip instanceof Response) return trip;

    const snap = await tokensOf(tripId).get();
    const active = snap.docs.find((d) => teacherLinkExpiry(trip.endDate, d.data().createdAt.toDate()) > new Date());
    return jsonNoStore({ token: active?.id ?? null });
  } catch (err) {
    console.error("bus-check-link GET error:", err);
    return fail("server", 500);
  }
}

/** Creates the link. A previous one stops working. */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { tripId } = await params;
    const trip = await authorizeTripMember(req, tripId);
    if (trip instanceof Response) return trip;

    const db = getAdminDb();
    const token = crypto.randomUUID();
    const formRef = db.collection("trips").doc(tripId).collection("appendices").doc("bus-check");
    await db.runTransaction(async (tx) => {
      const [existing, form] = await Promise.all([tx.get(tokensOf(tripId)), tx.get(formRef)]);
      existing.docs.forEach((d) => tx.delete(d.ref));
      tx.set(db.collection("busCheckTokens").doc(token), { tripId, createdAt: new Date() });
      // Two people can only edit side by side in the per-bus shape.
      const raw = form.data();
      if (isLegacyBusCheck(raw)) {
        tx.update(formRef, {
          items: Object.fromEntries(parseBusCheck(raw).map((b) => [b.id, toStoredBus(b)])),
          buses: FieldValue.delete(),
        });
      }
    });
    return jsonNoStore({ token });
  } catch (err) {
    console.error("bus-check-link POST error:", err);
    return fail("server", 500);
  }
}
