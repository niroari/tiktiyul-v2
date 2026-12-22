import type { Firestore } from "firebase-admin/firestore";
import { deleteRefs, TRIP_LINK_COLLECTIONS } from "@/lib/server/trip-links";

// Records kept outside the trip document that point at it with a tripId field.
// A new collection like this must be added here, or its records outlive the trip.
const LINKED_COLLECTIONS = [
  ...Object.values(TRIP_LINK_COLLECTIONS),
  "signatures",
  // Left over from the removed Telegram bot. Nothing writes these any more, but
  // trips created before its removal may still have records here.
  "tripPinCodes",
  "trip_pin_codes",
  "telegram_sessions",
  "trip_reminders",
  "trip_alert_logs",
];

type FileStore = { deleteFiles(query: { prefix: string }): Promise<unknown> };

/**
 * Permanently deletes a trip and everything stored for it.
 * Links go first, so nobody can write through them meanwhile. The trip itself goes last:
 * if a step fails, the owner still sees the trip and can delete it again.
 */
export async function deleteTripData(db: Firestore, files: FileStore, tripId: string): Promise<void> {
  if (!tripId) throw new Error("tripId is required");

  const snaps = await Promise.all(
    LINKED_COLLECTIONS.map((name) => db.collection(name).where("tripId", "==", tripId).select().get())
  );
  await deleteRefs(db, snaps.flatMap((snap) => snap.docs.map((d) => d.ref)));

  // The slash keeps the prefix from matching another trip whose id starts the same.
  await files.deleteFiles({ prefix: `trips/${tripId}/` });

  const tripRef = db.collection("trips").doc(tripId);
  for (const collection of await tripRef.listCollections()) {
    await db.recursiveDelete(collection);
  }
  await tripRef.delete();
}
