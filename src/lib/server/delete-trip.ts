import type { Firestore } from "firebase-admin/firestore";

// Records kept outside the trip document that point at it with a tripId field.
// A new collection like this must be added here, or its records outlive the trip.
const LINKED_COLLECTIONS = [
  "inviteTokens",
  "classTokens",
  "roomFillTokens",
  "tripViewTokens",
  "busCheckTokens",
  "tripPinCodes",
  "trip_pin_codes",
  "signatures",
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
  const refs = snaps.flatMap((snap) => snap.docs.map((d) => d.ref));
  for (let i = 0; i < refs.length; i += 400) {
    const batch = db.batch();
    refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }

  // The slash keeps the prefix from matching another trip whose id starts the same.
  await files.deleteFiles({ prefix: `trips/${tripId}/` });

  const tripRef = db.collection("trips").doc(tripId);
  for (const collection of await tripRef.listCollections()) {
    await db.recursiveDelete(collection);
  }
  await tripRef.delete();
}
