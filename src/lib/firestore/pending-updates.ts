import {
  collection,
  doc,
  setDoc,
  updateDoc,
  onSnapshot,
  runTransaction,
  query,
  where,
  serverTimestamp,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { PendingUpdate } from "@/lib/types";
import { applyRoomProposal, type Room } from "@/lib/rooms";

function col(tripId: string) {
  return collection(db, "trips", tripId, "pendingUpdates");
}

/** Submit a batch of proposed updates from the teacher edit page. One doc per student. */
export async function submitPendingUpdate(
  tripId: string,
  data: Omit<PendingUpdate, "id" | "submittedAt" | "status">
): Promise<void> {
  const ref = doc(col(tripId));
  await setDoc(ref, {
    ...data,
    status: "pending",
    submittedAt: serverTimestamp(),
  });
}

/** Approve or reject a pending update. */
export async function resolvePendingUpdate(
  tripId: string,
  updateId: string,
  resolution: "approved" | "rejected"
): Promise<void> {
  await updateDoc(doc(col(tripId), updateId), { status: resolution });
}

/** Merge a teacher's room proposal into the live rooms and mark it approved, atomically. */
export async function approveRoomProposal(
  tripId: string,
  update: PendingUpdate,
  classStudentIds: Set<string>
): Promise<void> {
  const roomsRef  = doc(db, "trips", tripId, "appendices", "rooms");
  const updateRef = doc(col(tripId), update.id);
  await runTransaction(db, async (tx) => {
    const updateSnap = await tx.get(updateRef);
    const roomsSnap  = await tx.get(roomsRef);
    if (updateSnap.data()?.status !== "pending") return; // already handled elsewhere
    const current = (roomsSnap.data()?.rooms ?? []) as Room[];
    const { rooms } = applyRoomProposal(current, update, classStudentIds);
    tx.set(roomsRef, { rooms, savedAt: serverTimestamp() }, { merge: true });
    tx.update(updateRef, { status: "approved" });
  });
}

/** Live subscription to all pending updates for a trip, oldest first. */
export function subscribeToPendingUpdates(
  tripId: string,
  callback: (updates: PendingUpdate[]) => void
): Unsubscribe {
  return onSnapshot(
    query(col(tripId), where("status", "==", "pending")),
    (snap) => callback(
      snap.docs
        .map((d) => ({ id: d.id, ...d.data() } as PendingUpdate))
        .sort((a, b) => (a.submittedAt?.toMillis() ?? 0) - (b.submittedAt?.toMillis() ?? 0))
    )
  );
}
