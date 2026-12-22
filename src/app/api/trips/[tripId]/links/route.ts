import type { NextRequest } from "next/server";
import { getAdminDb } from "@/lib/server/firebase-admin";
import { authorizeTripMember, fail, jsonNoStore } from "@/lib/server/trip-auth";
import { countTripLinks, revokeTripLinks } from "@/lib/server/trip-links";

type Ctx = { params: Promise<{ tripId: string }> };

/** How many links of each kind exist. */
export async function GET(req: NextRequest, { params }: Ctx) {
  try {
    const { tripId } = await params;
    const trip = await authorizeTripMember(req, tripId);
    if (trip instanceof Response) return trip;
    return jsonNoStore({ counts: await countTripLinks(getAdminDb(), tripId) });
  } catch (err) {
    console.error("trip links GET error:", err);
    return fail("server", 500);
  }
}

/** Disables all of them. Returns how many were disabled. */
export async function DELETE(req: NextRequest, { params }: Ctx) {
  try {
    const { tripId } = await params;
    const trip = await authorizeTripMember(req, tripId);
    if (trip instanceof Response) return trip;
    return jsonNoStore({ counts: await revokeTripLinks(getAdminDb(), tripId) });
  } catch (err) {
    console.error("trip links DELETE error:", err);
    return fail("server", 500);
  }
}
