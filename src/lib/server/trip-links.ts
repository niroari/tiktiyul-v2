import { FieldValue, type DocumentReference, type Firestore } from "firebase-admin/firestore";
import { TRIP_LINK_KINDS, type TripLinkCounts, type TripLinkKind } from "@/lib/trip-links";

// The document ID is the token, so deleting the document kills the link for good.
export const TRIP_LINK_COLLECTIONS: Record<TripLinkKind, string> = {
  teacher:      "tripViewTokens",
  "class-edit": "classTokens",
  "room-fill":  "roomFillTokens",
  "bus-check":  "busCheckTokens",
  invite:       "inviteTokens",
};

async function findLinks(db: Firestore, tripId: string) {
  if (!tripId) throw new Error("tripId is required");
  const snaps = await Promise.all(
    TRIP_LINK_KINDS.map((kind) =>
      db.collection(TRIP_LINK_COLLECTIONS[kind]).where("tripId", "==", tripId).select().get()
    )
  );
  return {
    counts: Object.fromEntries(TRIP_LINK_KINDS.map((kind, i) => [kind, snaps[i].size])) as TripLinkCounts,
    refs: snaps.flatMap((snap) => snap.docs.map((d) => d.ref)),
  };
}

export async function deleteRefs(db: Firestore, refs: DocumentReference[]): Promise<void> {
  for (let i = 0; i < refs.length; i += 400) {
    const batch = db.batch();
    refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
    await batch.commit();
  }
}

/** Every existing link of the trip, including expired ones. */
export async function countTripLinks(db: Firestore, tripId: string): Promise<TripLinkCounts> {
  return (await findLinks(db, tripId)).counts;
}

/** Permanently disables every existing link of the trip. New links can be created afterwards. */
export async function revokeTripLinks(db: Firestore, tripId: string): Promise<TripLinkCounts> {
  const { counts, refs } = await findLinks(db, tripId);
  await deleteRefs(db, refs);
  if (counts.invite > 0) {
    await db.collection("trips").doc(tripId).update({ inviteToken: FieldValue.delete() });
  }
  return counts;
}
