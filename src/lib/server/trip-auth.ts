import type { NextRequest } from "next/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { getAdminDb } from "@/lib/server/firebase-admin";
import type { Trip } from "@/lib/types";

const NO_STORE = { "Cache-Control": "no-store" };

export function jsonNoStore(body: unknown, status = 200) {
  return Response.json(body, { status, headers: NO_STORE });
}

export function fail(error: string, status: number) {
  return jsonNoStore({ error }, status);
}

// Not firebase-admin/auth: it require()s the ESM-only jose package, which crashes on Vercel.
// The checks follow Firebase's documentation for verifying ID tokens with a JWT library.
const GOOGLE_KEYS = createRemoteJWKSet(
  new URL("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com")
);

/** Uid of the signed-in caller (Firebase ID token in the Authorization header), or null. */
export async function getCallerUid(req: NextRequest): Promise<string | null> {
  const idToken = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!idToken) return null;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) throw new Error("NEXT_PUBLIC_FIREBASE_PROJECT_ID is not set");
  try {
    const { payload } = await jwtVerify(idToken, GOOGLE_KEYS, {
      algorithms: ["RS256"],
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      requiredClaims: ["sub", "iat", "exp"],
    });
    return payload.sub || null;
  } catch (err) {
    console.warn("ID token rejected:", err instanceof Error ? err.message : err);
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
