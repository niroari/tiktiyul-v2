import {
  collection,
  doc,
  setDoc,
  getDocs,
  query,
  where,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";
import { db } from "@/lib/firebase";

export type RoomFillToken = {
  token: string;
  tripId: string;
  class: string;
  tripName: string;
  schoolName: string;
  createdAt: Timestamp;
  expiresAt: Timestamp;
};

const col = collection(db, "roomFillTokens");

export async function createRoomFillToken(
  tripId: string,
  className: string,
  tripName: string,
  schoolName: string
): Promise<string> {
  const token = crypto.randomUUID();
  const expiry = new Date();
  expiry.setDate(expiry.getDate() + 60);
  await setDoc(doc(col, token), {
    token,
    tripId,
    class: className,
    tripName,
    schoolName,
    createdAt: serverTimestamp(),
    expiresAt: Timestamp.fromDate(expiry),
  });
  return token;
}

/** Newest first, so a regenerated link replaces the previous one in the UI. */
export async function listRoomFillTokensForTrip(tripId: string): Promise<RoomFillToken[]> {
  const snap = await getDocs(query(col, where("tripId", "==", tripId)));
  return snap.docs
    .map((d) => ({ token: d.id, ...d.data() } as RoomFillToken))
    .sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
}
