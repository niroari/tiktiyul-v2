"use client";

import { useEffect, useState } from "react";
import { arrayRemove, arrayUnion } from "firebase/firestore";
import { saveAppendix, subscribeToAppendix } from "@/lib/firestore/appendix";
import { useParents } from "@/hooks/use-parents";
import { useStudents } from "@/hooks/use-students";
import { useTrip } from "@/hooks/use-trip";
import type { StaffMember, WalkingGroup } from "@/lib/types";
import { AppendixActions, esc } from "@/components/appendix-actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

const DOC_ID = "walking-groups";

type Walker = {
  id: string;
  kind: "staff" | "parent";
  name: string;
  detail: string;
  phone: string;
};

type Groups = Record<string, Partial<WalkingGroup>>;

function isInGroup(group: Partial<WalkingGroup> | undefined, walker: Walker) {
  const ids = walker.kind === "staff" ? group?.staffIds : group?.parentIds;
  return ids?.includes(walker.id) ?? false;
}

// ─── Picker dialog ───────────────────────────────────────────────────────────

type PickerProps = {
  className: string;
  classes: string[];
  walkers: Walker[];
  groups: Groups;
  error: string;
  onToggle: (className: string, walker: Walker) => void;
  onClose: () => void;
};

function WalkerPicker({ className, classes, walkers, groups, error, onToggle, onClose }: PickerProps) {
  const [search, setSearch] = useState("");
  const query = search.trim();
  const matches = walkers.filter((w) => `${w.name} ${w.detail}`.includes(query));
  const sections = [
    { title: "צוות", items: matches.filter((w) => w.kind === "staff") },
    { title: "הורים מלווים", items: matches.filter((w) => w.kind === "parent") },
  ].filter((s) => s.items.length > 0);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-sm" dir="rtl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>מי הולכים עם {className}?</DialogTitle>
        </DialogHeader>

        <Input
          placeholder="חיפוש לפי שם או תפקיד"
          aria-label="חיפוש מלווים"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <div className="max-h-[50vh] overflow-y-auto space-y-3">
          {sections.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {walkers.length === 0 ? "אין עדיין אנשי צוות או הורים מלווים" : "לא נמצאו תוצאות"}
            </p>
          )}
          {sections.map((section) => (
            <div key={section.title}>
              <p className="px-2 pb-1 text-xs font-semibold text-muted-foreground">{section.title}</p>
              <ul>
                {section.items.map((walker) => {
                  const otherClasses = classes.filter(
                    (c) => c !== className && isInGroup(groups[c], walker)
                  );
                  return (
                    <li key={walker.id}>
                      <label className="flex items-center gap-3 px-2 py-2 rounded-[var(--radius-sm)] cursor-pointer hover:bg-muted transition-colors">
                        <input
                          type="checkbox"
                          className="w-4 h-4 accent-primary flex-shrink-0"
                          checked={isInGroup(groups[className], walker)}
                          onChange={() => onToggle(className, walker)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-foreground">{walker.name}</span>
                          {walker.detail && (
                            <span className="block text-xs text-muted-foreground">{walker.detail}</span>
                          )}
                        </span>
                        {otherClasses.length > 0 && (
                          <span className="text-xs text-muted-foreground">גם עם {otherClasses.join(", ")}</span>
                        )}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        <DialogFooter>
          <Button onClick={onClose}>סיום</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ─── Card ────────────────────────────────────────────────────────────────────

type CardProps = {
  tripId: string;
  staff: StaffMember[];
  staffLoading: boolean;
};

export function WalkingGroupsCard({ tripId, staff, staffLoading }: CardProps) {
  const { trip, loading: tripLoading } = useTrip(tripId);
  const { students, loading: studentsLoading } = useStudents(tripId);
  const { parents, loading: parentsLoading } = useParents(tripId);

  const [groups, setGroups] = useState<Groups>({});
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [pickerClass, setPickerClass] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    return subscribeToAppendix(tripId, DOC_ID, (data) => {
      setGroups((data?.groups as Groups | undefined) ?? {});
      setGroupsLoading(false);
    });
  }, [tripId]);

  const loading = staffLoading || tripLoading || studentsLoading || parentsLoading || groupsLoading;

  const going = students.filter((s) => s.isGoing);
  // Lists imported without a class column fall back to the classes defined on the trip.
  const studentsHaveClasses = going.some((s) => s.class);
  const classNames = studentsHaveClasses
    ? going.map((s) => s.class)
    : (trip?.classes ?? []).map((c) => c.name);
  const classes = [...new Set(classNames.filter(Boolean))].sort((a, b) => a.localeCompare(b, "he"));

  const walkers: Walker[] = [
    ...staff.map((s): Walker => ({
      id: s.id, kind: "staff", name: s.name, detail: s.role, phone: s.phone,
    })),
    ...parents.map((p): Walker => ({
      id: p.id,
      kind: "parent",
      name: p.name,
      detail: p.childName ? `הורה של ${p.childName}${p.childClass ? ` (${p.childClass})` : ""}` : "הורה",
      phone: p.phone,
    })),
  ];

  const unassignedStaff = walkers.filter(
    (w) => w.kind === "staff" && !classes.some((c) => isInGroup(groups[c], w))
  );

  function studentCount(className: string) {
    return studentsHaveClasses
      ? going.filter((s) => s.class === className).length
      : trip?.classes.find((c) => c.name === className)?.studentCount ?? 0;
  }

  function walkersOf(className: string) {
    return walkers.filter((w) => isInGroup(groups[className], w));
  }

  // Writes only this person in this class, so simultaneous editors don't overwrite each other.
  async function toggle(className: string, walker: Walker) {
    setError("");
    const field = walker.kind === "staff" ? "staffIds" : "parentIds";
    const change = isInGroup(groups[className], walker) ? arrayRemove(walker.id) : arrayUnion(walker.id);
    try {
      await saveAppendix(tripId, DOC_ID, { groups: { [className]: { [field]: change } } });
    } catch (err) {
      console.error("Failed to save walking groups", err);
      setError("השמירה נכשלה. בדקו את החיבור ונסו שוב.");
    }
  }

  function getHTML() {
    const rows = classes.map((className) => {
      const people = walkersOf(className).map((w) => `
        <div>${esc(w.name)}${w.kind === "parent" ? " (הורה)" : ""}${
          w.phone ? ` · <span dir="ltr" style="display:inline-block">${esc(w.phone)}</span>` : ""
        }</div>`).join("");
      return `
        <tr style="page-break-inside:avoid;break-inside:avoid">
          <td style="font-weight:bold">${esc(className)}</td>
          <td style="text-align:center"><span dir="ltr">${studentCount(className)}</span></td>
          <td>${people || "—"}</td>
        </tr>`;
    }).join("");

    return `
      <div class="header">
        <div class="ministry">${esc([trip?.schoolName, trip?.name].filter(Boolean).join(" · "))}</div>
        <div class="title">חלוקת הליכה במסלולים</div>
      </div>
      <table>
        <thead><tr>
          <th style="width:18%">כיתה</th>
          <th style="width:14%;text-align:center">תלמידים</th>
          <th>הולכים עם הכיתה</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>`;
  }

  return (
    <section className="min-w-0">
      <div className="mb-6 min-h-8">
        <h2 className="text-xl font-semibold text-foreground">חלוקת הליכה במסלולים</h2>
        <p className="text-sm text-muted-foreground mt-0.5">מי הולכים עם כל כיתה</p>
      </div>

      {error && !pickerClass && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}

      <div className="bg-card rounded-[var(--radius)] border border-border shadow-[var(--shadow-card)] overflow-hidden">
        {loading ? (
          <div className="p-10 text-center text-muted-foreground text-sm">טוען...</div>
        ) : classes.length === 0 ? (
          <div className="p-10 text-center text-muted-foreground text-sm">
            אין עדיין כיתות. הוסיפו תלמידים יוצאים כדי לחלק מלווים.
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2.5 text-right font-medium w-28">כיתה</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">הולכים עם הכיתה</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {classes.map((className) => {
                const assigned = walkersOf(className);
                return (
                  <tr key={className}>
                    <th scope="row" className="px-4 py-3 text-right align-top font-normal">
                      <span className="block font-medium text-foreground">{className}</span>
                      <span className="block text-xs text-muted-foreground mt-0.5">
                        <span dir="ltr" className="inline-block">{studentCount(className)}</span> תלמידים
                      </span>
                    </th>
                    <td className="px-4 py-3 align-top">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {assigned.length === 0 && (
                          <span className="text-xs text-muted-foreground">אין מלווים</span>
                        )}
                        {assigned.map((w) => (
                          <span
                            key={`${w.kind}-${w.id}`}
                            title={w.detail}
                            className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pr-2.5 pl-1 text-xs text-foreground"
                          >
                            {w.name}
                            {w.kind === "parent" && <span className="text-muted-foreground">הורה</span>}
                            <button
                              type="button"
                              onClick={() => toggle(className, w)}
                              aria-label={`הסר את ${w.name} מ${className}`}
                              className="w-5 h-5 rounded-full text-muted-foreground hover:text-destructive transition-colors"
                            >
                              ×
                            </button>
                          </span>
                        ))}
                        <button
                          type="button"
                          onClick={() => { setError(""); setPickerClass(className); }}
                          aria-label={`הוסף מלווים ל${className}`}
                          className="rounded-full border border-dashed border-border px-2.5 py-1 text-xs text-primary hover:bg-muted transition-colors"
                        >
                          + הוסף
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {!loading && classes.length > 0 && (
        <>
          {unassignedStaff.length > 0 && (
            <p className="mt-3 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">צוות שעדיין לא שובץ:</span>{" "}
              {unassignedStaff.map((w) => w.name).join(", ")}
            </p>
          )}
          <AppendixActions title="חלוקת הליכה במסלולים" getHTML={getHTML} />
        </>
      )}

      {pickerClass && (
        <WalkerPicker
          className={pickerClass}
          classes={classes}
          walkers={walkers}
          groups={groups}
          error={error}
          onToggle={toggle}
          onClose={() => setPickerClass(null)}
        />
      )}
    </section>
  );
}
