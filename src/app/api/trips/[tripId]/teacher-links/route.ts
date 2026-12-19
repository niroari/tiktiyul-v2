import type { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { authorizeTripMember, fail, jsonNoStore } from "@/lib/server/trip-auth";
import { teacherLinkExpiry, type TeacherLink } from "@/lib/trip-view";

type Ctx = { params: Promise<{ tripId: string }> };

// Only this server touches the collection: Firestore rules don't mention it, so clients are denied.
function tokensCollection() {
  return getAdminDb().collection("tripViewTokens");
}

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { tripId } = await params;
    const trip = await authorizeTripMember(req, tripId);
    if (trip instanceof Response) return trip;

    const snap = await tokensCollection().where("tripId", "==", tripId).get();
    const now = new Date();
    const links: TeacherLink[] = snap.docs
      .filter((d) => teacherLinkExpiry(trip.endDate, d.data().createdAt.toDate()) > now)
      .map((d) => ({ class: d.data().class, token: d.id }));
    return jsonNoStore({ links });
  } catch (err) {
    console.error("teacher-links GET error:", err);
    return fail("server", 500);
  }
}

/** Create a link for each class in the body. An existing link of that class stops working. */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { tripId } = await params;
    const trip = await authorizeTripMember(req, tripId);
    if (trip instanceof Response) return trip;

    const body = (await req.json().catch(() => null)) as { classes?: unknown } | null;
    const classes = body?.classes;
    if (
      !Array.isArray(classes) || classes.length === 0 || classes.length > 60 ||
      !classes.every((c): c is string => typeof c === "string" && c.length > 0 && c.length <= 50)
    ) return fail("bad-request", 400);

    const unique = [...new Set(classes)];
    const col = tokensCollection();
    const links = await getAdminDb().runTransaction(async (tx) => {
      const existing = await tx.get(col.where("tripId", "==", tripId));
      existing.docs.filter((d) => unique.includes(d.data().class)).forEach((d) => tx.delete(d.ref));
      return unique.map((className): TeacherLink => {
        const token = crypto.randomUUID();
        tx.set(col.doc(token), { tripId, class: className, createdAt: new Date() });
        return { class: className, token };
      });
    });
    return jsonNoStore({ links });
  } catch (err) {
    console.error("teacher-links POST error:", err);
    return fail("server", 500);
  }
}
