import type { NextRequest } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { getAdminApp, getAdminDb } from "@/lib/server/firebase-admin";
import type { Trip } from "@/lib/types";

const NO_STORE = { "Cache-Control": "no-store" };

export function jsonNoStore(body: unknown, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

export function fail(error: string, status: number) {
  return jsonNoStore({ error }, status);
}

/** Uid of the signed-in caller (Firebase ID token in the Authorization header), or null. */
export async function getCallerUid(req: NextRequest): Promise<string | null> {
  const idToken = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!idToken) return null;
  try {
    return (await getAuth(getAdminApp()).verifyIdToken(idToken)).uid;
  } catch {
    return null;
  }
}

/** Returns the trip when the caller is its owner or a collaborator, otherwise an error response. */
export async function authorizeTripMember(req: NextRequest, tripId: unknown): Promise<Partial<Trip> | Response> {
  const uid = await getCallerUid(req);
  if (!uid) return fail("unauthenticated", 401);
  // Firestore doc IDs can't contain slashes
  if (typeof tripId !== "string" || !/^[\w-]{1,128}$/.test(tripId)) return fail("forbidden", 403);
  const trip = (await getAdminDb().collection("trips").doc(tripId).get()).data() as Partial<Trip> | undefined;
  if (!trip || (trip.ownerUid !== uid && !trip.collaborators?.includes(uid))) return fail("forbidden", 403);
  return trip;
}
