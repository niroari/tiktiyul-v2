import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { fail, getCallerUid, jsonNoStore } from "@/lib/server/trip-auth";

/** Adds the signed-in caller to the trip the invite link belongs to. */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  try {
    const uid = await getCallerUid(req);
    if (!uid) return fail("unauthenticated", 401);
    if (!/^[\w-]{10,64}$/.test(token)) return fail("invalid", 404);

    const db = getAdminDb();
    const tripId = (await db.collection("inviteTokens").doc(token).get()).data()?.tripId as string | undefined;
    if (!tripId) return fail("invalid", 404);

    const tripRef = db.collection("trips").doc(tripId);
    const trip = (await tripRef.get()).data();
    if (!trip) return fail("invalid", 404);
    if (trip.ownerUid !== uid) {
      await tripRef.update({ collaborators: FieldValue.arrayUnion(uid), updatedAt: FieldValue.serverTimestamp() });
    }
    return jsonNoStore({ tripId });
  } catch (err) {
    console.error("join API error:", err);
    return fail("server", 500);
  }
}
