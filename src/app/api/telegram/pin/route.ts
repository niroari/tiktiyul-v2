import type { NextRequest } from "next/server";
import { generateTripPin } from "@/lib/server/session-manager";
import { authorizeTripMember, fail, jsonNoStore } from "@/lib/server/trip-auth";

/** A PIN connects a Telegram chat to all of the trip's data, so only trip members may create one. */
export async function POST(req: NextRequest) {
  try {
    const body = (await req.json().catch(() => null)) as { tripId?: unknown } | null;
    const trip = await authorizeTripMember(req, body?.tripId);
    if (trip instanceof Response) return trip;
    return jsonNoStore({ pin: await generateTripPin(body!.tripId as string) });
  } catch (err) {
    console.error("Error generating trip PIN:", err);
    return fail("server", 500);
  }
}
