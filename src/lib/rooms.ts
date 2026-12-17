// Room-assignment logic shared by the rooms page, the teacher link and the approval page.
// Keep this file free of Firebase imports — it runs on both client and server.

export type Room = {
  id: string;
  number: string;
  gender: "male" | "female";
  studentIds: string[];
  capacity?: number;   // set when created from hostel spec
  classLabel?: string; // set when auto-allocated by class (before students are assigned)
  notes?: string;      // Note for the room
};

/** Minimal student shape exposed to the teacher page. */
export type RoomStudent = {
  id: string;
  firstName: string;
  lastName: string;
  class: string;
  gender: "male" | "female";
};

/** Response of GET /api/room-fill/[token]. */
export type RoomFillData = {
  tripId: string;
  class: string;
  tripName: string;
  schoolName: string;
  rooms: Array<Omit<Room, "classLabel" | "studentIds"> & {
    studentIds: string[];                       // students of this class
    others: Array<{ name: string; class: string }>; // roommates from other classes (read-only)
  }>;
  students: RoomStudent[];
  hasPending: boolean;
};

export type RoomProposal = {
  studentClass: string;
  proposedRooms?: Array<{ roomId: string; studentIds: string[]; notes?: string }>;
  proposedUnassignedIds?: string[];
};

/** Rooms labelled for the class, or already holding at least one of its students. */
export function roomsForClass<T extends Pick<Room, "classLabel" | "studentIds">>(
  rooms: T[],
  className: string,
  classStudentIds: Set<string>
): T[] {
  return rooms.filter(
    (r) => r.classLabel === className || r.studentIds.some((id) => classStudentIds.has(id))
  );
}

/**
 * Merge a teacher's proposal into the current rooms.
 * Only students of the proposal's class are moved. Students whose target room no
 * longer exists stay where they are and are returned in `skippedIds`.
 */
export function applyRoomProposal(
  rooms: Room[],
  proposal: RoomProposal,
  classStudentIds: Set<string>
): { rooms: Room[]; skippedIds: string[] } {
  const roomIds = new Set(rooms.map((r) => r.id));
  const target = new Map<string, string | null>(); // studentId → roomId, null = unassigned
  const notes = new Map<string, string>();
  const skippedIds: string[] = [];

  for (const id of proposal.proposedUnassignedIds ?? []) {
    if (classStudentIds.has(id)) target.set(id, null);
  }
  for (const p of proposal.proposedRooms ?? []) {
    if (p.notes !== undefined) notes.set(p.roomId, p.notes);
    for (const id of p.studentIds) {
      if (!classStudentIds.has(id)) continue;
      if (roomIds.has(p.roomId)) target.set(id, p.roomId);
      else skippedIds.push(id);
    }
  }

  const next = rooms.map((room) => {
    const kept = room.studentIds.filter((id) => !target.has(id) || target.get(id) === room.id);
    const added = [...target].filter(([id, r]) => r === room.id && !kept.includes(id)).map(([id]) => id);
    const studentIds = [...kept, ...added];
    const updated: Room = { ...room, studentIds };
    const note = notes.get(room.id);
    if (note !== undefined) updated.notes = note;
    // A room the class just emptied still belongs to it — otherwise it would vanish from the teacher's link.
    if (studentIds.length === 0 && room.studentIds.length > 0 && !room.classLabel) {
      updated.classLabel = proposal.studentClass;
    }
    return updated;
  });

  return { rooms: next, skippedIds };
}
