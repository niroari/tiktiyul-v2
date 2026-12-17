"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useStudents } from "@/hooks/use-students";
import { subscribeToPendingUpdates, resolvePendingUpdate, approveRoomProposal } from "@/lib/firestore/pending-updates";
import { updateStudent } from "@/lib/firestore/students";
import { getAppendix, saveAppendix, subscribeToAppendix } from "@/lib/firestore/appendix";
import { applyRoomProposal, type Room } from "@/lib/rooms";
import type { PendingUpdate, Student } from "@/lib/types";

// ── Diff helpers ───────────────────────────────────────────────────────────────

type DiffRow = { field: string; before: string; after: string };

function computeDiff(update: PendingUpdate, current: Student | undefined): DiffRow[] {
  if (!current || update.type === "room-assignment") return [];
  const rows: DiffRow[] = [];

  if (update.proposedIsGoing !== current.isGoing) {
    rows.push({
      field: "יוצא לטיול",
      before: current.isGoing ? "כן" : "לא",
      after: update.proposedIsGoing ? "כן" : "לא",
    });
  }

  const dietLabels: Record<string, string> = { vegetarian: "צמחוני", vegan: "טבעוני", glutenFree: "ללא גלוטן" };
  for (const flag of ["vegetarian", "vegan", "glutenFree"] as const) {
    const before = current.dietaryFlags?.[flag] ?? false;
    const after  = update.proposedDietaryFlags?.[flag] ?? false;
    if (before !== after) {
      rows.push({ field: `מזון — ${dietLabels[flag]}`, before: before ? "✓" : "—", after: after ? "✓" : "—" });
    }
  }

  const beforeNotes = (current.medicalNotes ?? "").trim();
  const afterNotes  = (update.proposedMedicalNotes ?? "").trim();
  if (beforeNotes !== afterNotes) {
    rows.push({ field: "הערות רפואיות", before: beforeNotes || "—", after: afterNotes || "—" });
  }

  const beforeGeneral = (current.notes ?? "").trim();
  const afterGeneral  = (update.proposedNotes ?? "").trim();
  if (beforeGeneral !== afterGeneral) {
    rows.push({ field: "הערות", before: beforeGeneral || "—", after: afterGeneral || "—" });
  }

  return rows;
}

// ── Room proposal diff ─────────────────────────────────────────────────────────

function RoomProposalDiff({ update, rooms, studentById, classIds }: {
  update: PendingUpdate;
  rooms: Room[] | null;
  studentById: Record<string, Student>;
  classIds: Set<string>;
}) {
  if (!rooms || classIds.size === 0) {
    return <p className="px-4 py-3 text-sm text-muted-foreground">טוען...</p>;
  }
  const { rooms: after, skippedIds } = applyRoomProposal(rooms, update, classIds);
  const changed = after.flatMap((next, i) => {
    const prev    = rooms[i];
    const added   = next.studentIds.filter((id) => !prev.studentIds.includes(id));
    const removed = prev.studentIds.filter((id) => !next.studentIds.includes(id));
    const noteChanged = (prev.notes ?? "") !== (next.notes ?? "");
    return added.length || removed.length || noteChanged
      ? [{ prev, next, added, removed, noteChanged }]
      : [];
  });
  const name = (id: string) => {
    const s = studentById[id];
    return s ? `${s.lastName} ${s.firstName}` : null;
  };

  return (
    <div className="px-4 py-3 space-y-3">
      {changed.length === 0 && (
        <p className="text-sm text-muted-foreground">לא זוהו שינויים לעומת השיבוץ הקיים.</p>
      )}
      {changed.map(({ prev, next, added, removed, noteChanged }) => {
        const count = next.studentIds.filter((id) => studentById[id]?.isGoing).length;
        const over  = next.capacity !== undefined && count > next.capacity;
        return (
          <div key={next.id} className="flex flex-col sm:flex-row sm:items-start gap-1.5 sm:gap-3">
            <div className="sm:w-32 flex-shrink-0 text-xs">
              <p className="font-medium text-foreground">
                {next.number ? `חדר ${next.number}` : "חדר ללא מספר"} · {next.gender === "female" ? "בנות" : "בנים"}
              </p>
              <p className={over ? "text-amber-600 font-medium" : "text-muted-foreground"}>
                {next.capacity !== undefined ? `${count} מתוך ${next.capacity}` : `${count} תלמידים`}
                {over ? " — חריגה" : ""}
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1">
                {next.studentIds.map((id) => name(id) && (
                  <span
                    key={id}
                    className={`text-xs rounded-full px-2 py-0.5 border ${
                      added.includes(id)
                        ? "bg-green-50 border-green-300 text-green-800 font-medium"
                        : "bg-muted/40 border-border text-muted-foreground"
                    }`}
                  >
                    {added.includes(id) ? "+ " : ""}{name(id)}
                  </span>
                ))}
                {removed.map((id) => name(id) && (
                  <span key={id} className="text-xs rounded-full px-2 py-0.5 border bg-red-50 border-red-200 text-red-700 line-through">
                    {name(id)}
                  </span>
                ))}
              </div>
              {noteChanged && (
                <p className="text-xs">
                  <span className="text-muted-foreground">📝 הערה: </span>
                  <span className="text-muted-foreground line-through">{prev.notes || "—"}</span>
                  {" ← "}
                  <span className="font-medium">{next.notes || "—"}</span>
                </p>
              )}
            </div>
          </div>
        );
      })}
      {skippedIds.length > 0 && (
        <p className="text-xs text-amber-700">
          ⚠️ חדר היעד נמחק, ולכן השיבוץ שלהם לא ישתנה: {skippedIds.map(name).filter(Boolean).join(", ")}
        </p>
      )}
    </div>
  );
}

// ── Component ──────────────────────────────────────────────────────────────────

export function PendingUpdatesClient() {
  const { tripId } = useParams<{ tripId: string }>();
  const { students, loading: studentsLoading } = useStudents(tripId);
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [updates, setUpdates] = useState<PendingUpdate[]>([]);
  const [resolving, setResolving] = useState<Record<string, boolean>>({});

  useEffect(() => {
    return subscribeToPendingUpdates(tripId, setUpdates);
  }, [tripId]);

  useEffect(() => {
    return subscribeToAppendix(tripId, "rooms", (raw) => setRooms((raw?.rooms ?? []) as Room[]));
  }, [tripId]);

  // Room proposals are merged per class, so they can't be approved before students load.
  const roomsReady = !studentsLoading && rooms !== null;

  const studentById = Object.fromEntries(students.map((s) => [s.id, s]));

  function classStudentIds(className: string) {
    return new Set(students.filter((s) => s.class === className).map((s) => s.id));
  }

  async function approve(update: PendingUpdate) {
    if (update.type === "room-assignment") {
      setResolving((r) => ({ ...r, [update.id]: true }));
      try { await approveRoomProposal(tripId, update, classStudentIds(update.studentClass)); }
      finally { setResolving((r) => ({ ...r, [update.id]: false })); }
      return;
    }
    setResolving((r) => ({ ...r, [update.id]: true }));
    try {
      await updateStudent(tripId, update.studentId!, {
        isGoing: update.proposedIsGoing,
        dietaryFlags: update.proposedDietaryFlags,
        medicalNotes: update.proposedMedicalNotes,
        notes: update.proposedNotes ?? "",
      });
      await resolvePendingUpdate(tripId, update.id, "approved");

      // If medical notes are non-empty, ensure the student appears in appendix yod
      if ((update.proposedMedicalNotes ?? "").trim()) {
        const yod = await getAppendix(tripId, "yod");
        const currentRows = ((yod?.rows ?? []) as { studentId: string }[]);
        if (!currentRows.find((r) => r.studentId === update.studentId)) {
          await saveAppendix(tripId, "yod", {
            rows: [
              ...currentRows,
              {
                id: crypto.randomUUID(),
                studentId: update.studentId,
                lastName: update.studentLastName,
                firstName: update.studentFirstName,
                class: update.studentClass,
                issue: update.proposedMedicalNotes,
                notes: "",
                certUrl: "",
                certName: "",
              },
            ],
          });
        }
      }
    } finally {
      setResolving((r) => ({ ...r, [update.id]: false }));
    }
  }

  async function reject(update: PendingUpdate) {
    setResolving((r) => ({ ...r, [update.id]: true }));
    try {
      await resolvePendingUpdate(tripId, update.id, "rejected");
    } finally {
      setResolving((r) => ({ ...r, [update.id]: false }));
    }
  }

  async function approveAll() {
    for (const u of updates) await approve(u);
  }

  // Split types
  const studentUpdates = updates.filter((u) => !u.type || u.type === "student");
  const roomUpdates    = updates.filter((u) => u.type === "room-assignment");

  // Group student updates by class
  const byClass: Record<string, PendingUpdate[]> = {};
  for (const u of studentUpdates) {
    if (!byClass[u.studentClass]) byClass[u.studentClass] = [];
    byClass[u.studentClass].push(u);
  }
  const sortedClasses = Object.keys(byClass).sort((a, b) => a.localeCompare(b, "he"));

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-xl font-semibold text-foreground">עדכונים ממתינים לאישור</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {updates.length > 0
              ? `${updates.length} עדכונים ממחנכים — בדוק/י ואשר/י`
              : "אין עדכונים ממתינים"}
          </p>
        </div>
        {updates.length > 1 && (
          <button
            onClick={approveAll}
            disabled={roomUpdates.length > 0 && !roomsReady}
            className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded-[var(--radius-sm)] hover:bg-primary/90 transition-colors"
          >
            אשר הכל ({updates.length})
          </button>
        )}
      </div>

      {updates.length === 0 && (
        <div className="bg-white rounded-[var(--radius)] border border-border shadow-[var(--shadow-card)] p-12 text-center">
          <p className="text-4xl mb-3">✅</p>
          <p className="text-muted-foreground text-sm">כל העדכונים טופלו. אין ממתינים.</p>
        </div>
      )}

      {/* Room assignment proposals */}
      {roomUpdates.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground px-1">הצעות שיבוץ חדרים</h2>
          {roomUpdates.map((update) => {
            const busy = resolving[update.id];
            return (
              <div key={update.id} className="bg-white rounded-[var(--radius)] border border-border shadow-[var(--shadow-card)] overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/30">
                  <div>
                    <span className="font-medium text-foreground">שיבוץ חדרים — כיתה {update.studentClass}</span>
                    <span className="mr-2 text-xs text-muted-foreground">
                      {update.submittedAt?.toDate().toLocaleString("he-IL", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => reject(update)}
                      disabled={busy}
                      className="text-xs px-3 py-1.5 border border-border rounded-[var(--radius-sm)] text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-colors disabled:opacity-40"
                    >
                      דחה
                    </button>
                    <button
                      onClick={() => approve(update)}
                      disabled={busy || !roomsReady}
                      className="text-xs px-3 py-1.5 bg-primary text-primary-foreground rounded-[var(--radius-sm)] hover:bg-primary/90 transition-colors disabled:opacity-40"
                    >
                      {busy ? "מעדכן..." : "אשר ועדכן"}
                    </button>
                  </div>
                </div>
                <RoomProposalDiff
                  update={update}
                  rooms={rooms}
                  studentById={studentById}
                  classIds={classStudentIds(update.studentClass)}
                />
              </div>
            );
          })}
        </div>
      )}

      {sortedClasses.map((className) => (
        <div key={className} className="space-y-3">
          <h2 className="text-sm font-semibold text-muted-foreground px-1">כיתה {className}</h2>
          {byClass[className].map((update) => {
            const current = studentById[update.studentId!];
            const diff = computeDiff(update, current);
            const busy = resolving[update.id];

            return (
              <div key={update.id} className="bg-white rounded-[var(--radius)] border border-border shadow-[var(--shadow-card)] overflow-hidden">
                {/* Student header */}
                <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/30">
                  <div>
                    <span className="font-medium text-foreground">
                      {update.studentLastName} {update.studentFirstName}
                    </span>
                    <span className="mr-2 text-xs text-muted-foreground">כיתה {update.studentClass}</span>
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => reject(update)}
                      disabled={busy}
                      className="text-xs px-3 py-1.5 border border-border rounded-[var(--radius-sm)] text-muted-foreground hover:text-destructive hover:border-destructive/40 transition-colors disabled:opacity-40"
                    >
                      דחה
                    </button>
                    <button
                      onClick={() => approve(update)}
                      disabled={busy}
                      className="text-xs px-3 py-1.5 bg-primary text-primary-foreground rounded-[var(--radius-sm)] hover:bg-primary/90 transition-colors disabled:opacity-40"
                    >
                      {busy ? "מעדכן..." : "אשר ועדכן"}
                    </button>
                  </div>
                </div>

                {/* Diff table */}
                {diff.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-muted-foreground">לא זוהו שינויים לעומת המידע הקיים.</p>
                ) : (
                  <table className="w-full text-sm">
                    <thead className="bg-muted/20 border-b border-border">
                      <tr>
                        <th className="text-right px-4 py-2 font-medium text-muted-foreground text-xs w-40">שדה</th>
                        <th className="text-right px-4 py-2 font-medium text-muted-foreground text-xs">לפני</th>
                        <th className="text-right px-4 py-2 font-medium text-muted-foreground text-xs">אחרי</th>
                      </tr>
                    </thead>
                    <tbody>
                      {diff.map((row, i) => (
                        <tr key={i} className="border-b border-border last:border-0">
                          <td className="px-4 py-2.5 text-muted-foreground text-xs">{row.field}</td>
                          <td className="px-4 py-2.5 text-muted-foreground line-through text-xs">{row.before}</td>
                          <td className="px-4 py-2.5 font-medium text-foreground text-xs">{row.after}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
