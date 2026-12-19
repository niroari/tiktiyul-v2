import type { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { fail, jsonNoStore } from "@/lib/server/trip-auth";
import type { ClassEditData } from "@/lib/class-edit";
import type { Student } from "@/lib/types";
import { byHebrewName } from "@/lib/vav";

/** Student details for a teacher's edit link. The token is the credential; only its class is exposed. */
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  // Firestore doc IDs can't contain slashes; tokens are always UUIDs.
  if (!/^[\w-]{10,64}$/.test(token)) return fail("invalid", 404);

  try {
    const db = getAdminDb();
    const tokenDoc = (await db.collection("classTokens").doc(token).get()).data();
    if (!tokenDoc) return fail("invalid", 404);
    if (!tokenDoc.expiresAt || tokenDoc.expiresAt.toDate() < new Date()) return fail("expired", 410);

    const snap = await db.collection("trips").doc(tokenDoc.tripId)
      .collection("students").where("class", "==", tokenDoc.class).get();

    const data: ClassEditData = {
      tripId: tokenDoc.tripId,
      class: tokenDoc.class,
      tripName: tokenDoc.tripName ?? "",
      schoolName: tokenDoc.schoolName ?? "",
      students: snap.docs
        .map((d) => ({ ...d.data(), id: d.id }) as Student)
        .sort(byHebrewName)
        .map((s) => ({
          id: s.id,
          firstName: s.firstName,
          lastName: s.lastName,
          class: s.class,
          isGoing: s.isGoing,
          dietaryFlags: {
            vegetarian: s.dietaryFlags?.vegetarian ?? false,
            vegan: s.dietaryFlags?.vegan ?? false,
            glutenFree: s.dietaryFlags?.glutenFree ?? false,
          },
          medicalNotes: s.medicalNotes ?? "",
          notes: s.notes ?? "",
        })),
    };
    return jsonNoStore(data);
  } catch (err) {
    console.error("class-edit API error:", err);
    return fail("server", 500);
  }
}
