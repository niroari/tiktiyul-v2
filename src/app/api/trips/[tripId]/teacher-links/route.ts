import type { NextRequest } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { getAdminApp, getAdminDb } from "@/lib/server/firebase-admin";
import { teacherLinkExpiry, type TeacherLink } from "@/lib/trip-view";
import type { Trip } from "@/lib/types";

type Ctx = { params: Promise<{ tripId: string }> };

const NO_STORE = { "Cache-Control": "no-store" };

function fail(error: string, status: number) {
  return Response.json({ error }, { status, headers: NO_STORE });
}

// Only this server touches the collection: Firestore rules don't mention it, so clients are denied.
function tokensCollection() {
  return getAdminDb().collection("tripViewTokens");
}

/** Returns the trip when the caller is its owner or a collaborator, otherwise an error response. */
async function authorize(req: NextRequest, tripId: string): Promise<Partial<Trip> | Response> {
  const idToken = req.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!idToken) return fail("unauthenticated", 401);
  let uid: string;
  try {
    uid = (await getAuth(getAdminApp()).verifyIdToken(idToken)).uid;
  } catch {
    return fail("unauthenticated", 401);
  }
  const trip = (await getAdminDb().collection("trips").doc(tripId).get()).data() as Partial<Trip> | undefined;
  if (!trip || (trip.ownerUid !== uid && !trip.collaborators?.includes(uid))) return fail("forbidden", 403);
  return trip;
}

export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { tripId } = await params;
    const trip = await authorize(req, tripId);
    if (trip instanceof Response) return trip;

    const snap = await tokensCollection().where("tripId", "==", tripId).get();
    const now = new Date();
    const links: TeacherLink[] = snap.docs
      .filter((d) => teacherLinkExpiry(trip.endDate, d.data().createdAt.toDate()) > now)
      .map((d) => ({ class: d.data().class, token: d.id }));
    return Response.json({ links }, { headers: NO_STORE });
  } catch (err) {
    console.error("teacher-links GET error:", err);
    return fail("server", 500);
  }
}

/** Create a link for each class in the body. An existing link of that class stops working. */
export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { tripId } = await params;
    const trip = await authorize(req, tripId);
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
    return Response.json({ links }, { headers: NO_STORE });
  } catch (err) {
    console.error("teacher-links POST error:", err);
    return fail("server", 500);
  }
}
