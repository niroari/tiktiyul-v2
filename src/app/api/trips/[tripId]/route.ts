import type { NextRequest } from "next/server";
import { getStorage } from "firebase-admin/storage";
import { deleteTripData } from "@/lib/server/delete-trip";
import { getAdminApp, getAdminDb } from "@/lib/server/firebase-admin";
import { authorizeTripMember, fail, getCallerUid, jsonNoStore } from "@/lib/server/trip-auth";

type Ctx = { params: Promise<{ tripId: string }> };

export const maxDuration = 60;

/** Permanently deletes the trip with all of its data. Owner only. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { tripId } = await params;
    const trip = await authorizeTripMember(req, tripId);
    if (trip instanceof Response) return trip;
    if (trip.ownerUid !== (await getCallerUid(req))) return fail("forbidden", 403);

    const bucket = getStorage(getAdminApp()).bucket(process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET);
    await deleteTripData(getAdminDb(), bucket, tripId);
    return jsonNoStore({ ok: true });
  } catch (err) {
    console.error("trip DELETE error:", err);
    return fail("server", 500);
  }
}
