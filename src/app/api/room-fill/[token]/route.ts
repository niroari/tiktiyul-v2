import type { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { roomsForClass, type Room, type RoomFillData } from "@/lib/rooms";
import type { Student } from "@/lib/types";

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: string, status: number) {
  return Response.json({ error }, { status, headers: NO_STORE });
}

/** Live room data for a teacher link. The token is the credential; only its class is exposed. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  // Firestore doc IDs can't contain slashes; tokens are always UUIDs.
  if (!/^[\w-]{10,64}$/.test(token)) return fail("invalid", 404);

  try {
    const db = getAdminDb();
    const tokenSnap = await db.collection("roomFillTokens").doc(token).get();
    const tokenDoc = tokenSnap.data();
    if (!tokenDoc) return fail("invalid", 404);
    if (!tokenDoc.expiresAt || tokenDoc.expiresAt.toDate() < new Date()) return fail("expired", 410);

    const className = tokenDoc.class as string;
    const trip = db.collection("trips").doc(tokenDoc.tripId);
    const [studentsSnap, roomsSnap, pendingSnap] = await Promise.all([
      trip.collection("students").get(),
      trip.collection("appendices").doc("rooms").get(),
      trip.collection("pendingUpdates").where("token", "==", token).where("status", "==", "pending").limit(1).get(),
    ]);

    const going = studentsSnap.docs
      .map((d) => ({ ...d.data(), id: d.id }) as Student)
      .filter((s) => s.isGoing);
    const byId = new Map(going.map((s) => [s.id, s]));
    const classStudents = going
      .filter((s) => s.class === className)
      .sort((a, b) => a.lastName.localeCompare(b.lastName, "he"));
    const classIds = new Set(classStudents.map((s) => s.id));
    const rooms = (roomsSnap.data()?.rooms ?? []) as Room[];

    const data: RoomFillData = {
      tripId: tokenDoc.tripId,
      class: className,
      tripName: tokenDoc.tripName ?? "",
      schoolName: tokenDoc.schoolName ?? "",
      rooms: roomsForClass(rooms, className, classIds).map((r) => ({
        id: r.id,
        number: r.number,
        gender: r.gender,
        capacity: r.capacity,
        notes: r.notes,
        studentIds: r.studentIds.filter((id) => classIds.has(id)),
        others: r.studentIds.flatMap((id) => {
          const s = byId.get(id);
          return s && !classIds.has(id)
            ? [{ name: `${s.firstName} ${s.lastName}`, class: s.class }]
            : [];
        }),
      })),
      students: classStudents.map(({ id, firstName, lastName, class: c, gender }) => ({
        id, firstName, lastName, class: c, gender,
      })),
      hasPending: !pendingSnap.empty,
    };
    return Response.json(data, { headers: NO_STORE });
  } catch (err) {
    console.error("room-fill API error:", err);
    return fail("server", 500);
  }
}
