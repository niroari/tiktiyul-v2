import type { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { buildTripView, teacherLinkExpiry } from "@/lib/trip-view";
import type { Room } from "@/lib/rooms";
import type { Student, Trip } from "@/lib/types";

const NO_STORE = { "Cache-Control": "no-store" };

// The page deletes its offline copy on "invalid" and "expired", so use them only when certain.
function fail(error: "invalid" | "expired" | "server", status: number) {
  return Response.json({ error }, { status, headers: NO_STORE });
}

/** Read-only trip data for a teacher link. The token is the credential and is scoped to one class. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  // Firestore doc IDs can't contain slashes; tokens are always UUIDs.
  if (!/^[\w-]{10,64}$/.test(token)) return fail("invalid", 404);

  try {
    const db = getAdminDb();
    const tokenDoc = (await db.collection("tripViewTokens").doc(token).get()).data();
    if (!tokenDoc) return fail("invalid", 404);

    const tripRef = db.collection("trips").doc(tokenDoc.tripId);
    const [tripSnap, studentsSnap, roomsSnap, vavSnap] = await Promise.all([
      tripRef.get(),
      tripRef.collection("students").get(),
      tripRef.collection("appendices").doc("rooms").get(),
      tripRef.collection("appendices").doc("vav").get(),
    ]);
    if (!tripSnap.exists) return fail("invalid", 404);

    const trip = tripSnap.data() as Partial<Trip>;
    const expiresAt = teacherLinkExpiry(trip.endDate, tokenDoc.createdAt.toDate());
    if (expiresAt < new Date()) return fail("expired", 410);

    const data = buildTripView({
      trip,
      className: tokenDoc.class,
      expiresAt,
      students: studentsSnap.docs.map((d) => ({ ...d.data(), id: d.id }) as Student),
      rooms: (roomsSnap.data()?.rooms ?? []) as Room[],
      vav: vavSnap.data(),
    });
    return Response.json(data, { headers: NO_STORE });
  } catch (err) {
    console.error("trip-view API error:", err);
    return fail("server", 500);
  }
}
