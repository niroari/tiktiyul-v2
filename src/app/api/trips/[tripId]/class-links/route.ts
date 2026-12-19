import type { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { authorizeTripMember, fail, jsonNoStore } from "@/lib/server/trip-auth";

type Ctx = { params: Promise<{ tripId: string }> };

// Teacher links that propose changes. The collections are closed to clients, because listing
// them would reveal every trip's links.
const COLLECTIONS = new Map<unknown, string>([
  ["class-edit", "classTokens"],
  ["room-fill", "roomFillTokens"],
]);

const LINK_DAYS = 60;

/** Links of one kind for the trip, newest first. */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { tripId } = await params;
    const trip = await authorizeTripMember(req, tripId);
    if (trip instanceof Response) return trip;
    const collection = COLLECTIONS.get(req.nextUrl.searchParams.get("kind"));
    if (!collection) return fail("bad-request", 400);

    const snap = await getAdminDb().collection(collection).where("tripId", "==", tripId).get();
    const links = snap.docs
      .sort((a, b) => (b.data().createdAt?.toMillis() ?? 0) - (a.data().createdAt?.toMillis() ?? 0))
      .map((d) => ({ token: d.id, class: d.data().class as string }));
    return jsonNoStore({ links });
  } catch (err) {
    console.error("class-links GET error:", err);
    return fail("server", 500);
  }
}

export async function POST(req: NextRequest, { params }: Ctx) {
  try {
    const { tripId } = await params;
    const trip = await authorizeTripMember(req, tripId);
    if (trip instanceof Response) return trip;

    const body = (await req.json().catch(() => null)) as { kind?: unknown; class?: unknown } | null;
    const collection = COLLECTIONS.get(body?.kind);
    const className = body?.class;
    if (!collection || typeof className !== "string" || !className || className.length > 50) {
      return fail("bad-request", 400);
    }

    const token = crypto.randomUUID();
    const now = new Date();
    await getAdminDb().collection(collection).doc(token).set({
      token,
      tripId,
      class: className,
      tripName: trip.name ?? "",
      schoolName: trip.schoolName ?? "",
      createdAt: now,
      expiresAt: new Date(now.getTime() + LINK_DAYS * 86_400_000),
    });
    return jsonNoStore({ token });
  } catch (err) {
    console.error("class-links POST error:", err);
    return fail("server", 500);
  }
}
