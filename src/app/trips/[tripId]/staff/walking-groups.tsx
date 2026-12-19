"use client";

import { useEffect, useState } from "react";
import { arrayRemove, arrayUnion, deleteField } from "firebase/firestore";
import { getAppendix, saveAppendix, subscribeToAppendix } from "@/lib/firestore/appendix";
import { useParents } from "@/hooks/use-parents";
import { useStudents } from "@/hooks/use-students";
import { useTrip } from "@/hooks/use-trip";
import type { StaffMember, WalkingGroup, WalkingGuide } from "@/lib/types";
import { extractVavGuides, normalizeName } from "@/lib/vav";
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
import { GuidesSection, type Guide } from "./walking-guides";

const DOC_ID = "walking-groups";

type Walker = {
  id: string;
  kind: "staff" | "parent" | "guide";
  name: string;
  detail: string;
  phone: string;
};

type Groups = Record<string, Partial<WalkingGroup>>;

// A table row: one class, or several classes that walk together and share everyone.
type Row = { label: string; classes: string[] };

const ID_FIELD = { staff: "staffIds", parent: "parentIds", guide: "guideIds" } as const;

type Column = "staff" | "guides";

// Guides have their own column; parents share the teachers' one and carry a tag.
function columnOf(walker: Walker): Column {
  return walker.kind === "guide" ? "guides" : "staff";
}

const SAVE_ERROR = "השמירה נכשלה. בדקו את החיבור ונסו שוב.";

function isInGroup(group: Partial<WalkingGroup> | undefined, walker: Walker) {
  return group?.[ID_FIELD[walker.kind]]?.includes(walker.id) ?? false;
}

function isInRow(groups: Groups, row: Row, walker: Walker) {
  return row.classes.some((c) => isInGroup(groups[c], walker));
}

function buildRows(classes: string[], joined: Record<string, string>): Row[] {
  const byGroup = new Map<string, string[]>();
  for (const c of classes) {
    const key = joined[c] ? `group:${joined[c]}` : `class:${c}`;
    byGroup.set(key, [...(byGroup.get(key) ?? []), c]);
  }
  return [...byGroup.values()].map((list) => ({ label: list.join(" + "), classes: list }));
}

// ─── Picker dialog ───────────────────────────────────────────────────────────

type PickerProps = {
  row: Row;
  rows: Row[];
  column: Column;
  walkers: Walker[];
  groups: Groups;
  error: string;
  onToggle: (row: Row, walker: Walker) => void;
  onClose: () => void;
};

function WalkerPicker({ row, rows, column, walkers, groups, error, onToggle, onClose }: PickerProps) {
  const [search, setSearch] = useState("");
  const query = search.trim();
  const matches = walkers.filter((w) => `${w.name} ${w.detail}`.includes(query));
  const sections = [
    { title: "צוות", items: matches.filter((w) => w.kind === "staff") },
    { title: "מדריכים", items: matches.filter((w) => w.kind === "guide") },
    { title: "הורים מלווים", items: matches.filter((w) => w.kind === "parent") },
  ].filter((s) => s.items.length > 0);

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-sm" dir="rtl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>
            {column === "guides" ? `אילו מדריכים עם ${row.label}?` : `מי הולכים עם ${row.label}?`}
          </DialogTitle>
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
              {walkers.length === 0 ? column === "guides"
                ? "אין עדיין מדריכים. אפשר להוסיף או לייבא אותם מעל הטבלה."
                : "אין עדיין אנשי צוות או הורים מלווים" : "לא נמצאו תוצאות"}
            </p>
          )}
          {sections.map((section) => (
            <div key={section.title}>
              <p className="px-2 pb-1 text-xs font-semibold text-muted-foreground">{section.title}</p>
              <ul>
                {section.items.map((walker) => {
                  const otherRows = rows.filter((r) => r !== row && isInRow(groups, r, walker));
                  return (
                    <li key={`${walker.kind}-${walker.id}`}>
                      <label className="flex items-center gap-3 px-2 py-2 rounded-[var(--radius-sm)] cursor-pointer hover:bg-muted transition-colors">
                        <input
                          type="checkbox"
                          className="w-4 h-4 accent-primary flex-shrink-0"
                          checked={isInRow(groups, row, walker)}
                          onChange={() => onToggle(row, walker)}
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium text-foreground">{walker.name}</span>
                          {walker.detail && (
                            <span className="block text-xs text-muted-foreground">{walker.detail}</span>
                          )}
                        </span>
                        {otherRows.length > 0 && (
                          <span className="text-xs text-muted-foreground">גם עם {otherRows.map((r) => r.label).join(", ")}</span>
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

// ─── Classes that walk together ──────────────────────────────────────────────

type JoinDialogProps = {
  className: string;
  rows: Row[];
  error: string;
  onJoin: (row: Row, other: Row) => void;
  onSeparate: (row: Row, className: string) => void;
  onClose: () => void;
};

function JoinDialog({ className, rows, error, onJoin, onSeparate, onClose }: JoinDialogProps) {
  const row = rows.find((r) => r.classes.includes(className));
  if (!row) return null;
  const options = rows
    .flatMap((r) => r.classes.map((name) => ({ name, row: r })))
    .filter((o) => o.name !== className)
    .sort((a, b) => a.name.localeCompare(b.name, "he"));

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-sm" dir="rtl" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>עם מי הולכת {className}?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          כיתות שהולכות ביחד מופיעות בשורה אחת, והמלווים של כולן משותפים.
        </p>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <ul className="max-h-[50vh] overflow-y-auto">
          {options.map((option) => {
            const together = option.row === row;
            const partners = together ? [] : option.row.classes.filter((c) => c !== option.name);
            return (
              <li key={option.name}>
                <label className="flex items-center gap-3 px-2 py-2 rounded-[var(--radius-sm)] cursor-pointer hover:bg-muted transition-colors">
                  <input
                    type="checkbox"
                    className="w-4 h-4 accent-primary flex-shrink-0"
                    checked={together}
                    onChange={() => (together ? onSeparate(row, option.name) : onJoin(row, option.row))}
                  />
                  <span className="flex-1 text-sm font-medium text-foreground">{option.name}</span>
                  {partners.length > 0 && (
                    <span className="text-xs text-muted-foreground">ביחד עם {partners.join(", ")}</span>
                  )}
                </label>
              </li>
            );
          })}
        </ul>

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
  const [guideMap, setGuideMap] = useState<Record<string, WalkingGuide>>({});
  const [joined, setJoined] = useState<Record<string, string>>({});
  const [groupsLoading, setGroupsLoading] = useState(true);
  const [picker, setPicker] = useState<{ className: string; column: Column } | null>(null);
  const [joinClass, setJoinClass] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [guideNotice, setGuideNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    return subscribeToAppendix(tripId, DOC_ID, (data) => {
      setGroups((data?.groups as Groups | undefined) ?? {});
      setGuideMap((data?.guides as Record<string, WalkingGuide> | undefined) ?? {});
      setJoined((data?.joined as Record<string, string> | undefined) ?? {});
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

  const rows = buildRows(classes, joined);
  const pickerRow = rows.find((r) => picker && r.classes.includes(picker.className));

  const guides: Guide[] = Object.entries(guideMap)
    .map(([id, g]) => ({ id, name: g.name, phone: g.phone }))
    .sort((a, b) => a.name.localeCompare(b.name, "he"));

  const walkers: Walker[] = [
    ...staff.map((s): Walker => ({
      id: s.id, kind: "staff", name: s.name, detail: s.role, phone: s.phone,
    })),
    ...guides.map((g): Walker => ({
      id: g.id, kind: "guide", name: g.name, detail: "", phone: g.phone,
    })),
    ...parents.map((p): Walker => ({
      id: p.id,
      kind: "parent",
      name: p.name,
      detail: p.childName ? `הורה של ${p.childName}${p.childClass ? ` (${p.childClass})` : ""}` : "הורה",
      phone: p.phone,
    })),
  ];

  function unassigned(kind: Walker["kind"]) {
    return walkers.filter((w) => w.kind === kind && !rows.some((r) => isInRow(groups, r, w)));
  }
  const unassignedLists = [
    { title: "צוות שעדיין לא שובץ:", people: unassigned("staff") },
    { title: "מדריכים שעדיין לא שובצו:", people: unassigned("guide") },
  ].filter((l) => l.people.length > 0);

  function studentCount(row: Row) {
    return row.classes.reduce((sum, className) => sum + (studentsHaveClasses
      ? going.filter((s) => s.class === className).length
      : trip?.classes.find((c) => c.name === className)?.studentCount ?? 0), 0);
  }

  function walkersOf(row: Row) {
    return walkers.filter((w) => isInRow(groups, row, w));
  }

  const hasParents = rows.some((r) => walkersOf(r).some((w) => w.kind === "parent"));
  const columns: { key: Column; title: string; empty: string; addLabel: string }[] = [
    { key: "staff", title: hasParents ? "מורים והורים" : "מורים", empty: "אין מלווים", addLabel: "הוסף מלווים" },
    { key: "guides", title: "מדריכים", empty: "אין מדריך", addLabel: "הוסף מדריכים" },
  ];

  // Each change writes only the entries it touches, so simultaneous editors don't overwrite each other.
  async function save(change: Record<string, unknown>) {
    setError("");
    try {
      await saveAppendix(tripId, DOC_ID, change);
      return true;
    } catch (err) {
      console.error("Failed to save walking groups", err);
      setError(SAVE_ERROR);
      return false;
    }
  }

  function toggle(row: Row, walker: Walker) {
    const change = isInRow(groups, row, walker) ? arrayRemove(walker.id) : arrayUnion(walker.id);
    return save({
      groups: Object.fromEntries(row.classes.map((c) => [c, { [ID_FIELD[walker.kind]]: change }])),
    });
  }

  // Everyone is written to every class, so separating later loses nobody.
  function join(row: Row, other: Row) {
    const all = [...row.classes, ...other.classes];
    const together = walkersOf({ label: "", classes: all });
    const shared: Record<string, unknown> = {};
    for (const kind of ["staff", "parent", "guide"] as const) {
      const ids = together.filter((w) => w.kind === kind).map((w) => w.id);
      if (ids.length > 0) shared[ID_FIELD[kind]] = arrayUnion(...ids);
    }
    const groupId = crypto.randomUUID();
    return save({
      joined: Object.fromEntries(all.map((c) => [c, groupId])),
      // An empty map would overwrite what is stored instead of merging into it.
      ...(Object.keys(shared).length > 0 && { groups: Object.fromEntries(all.map((c) => [c, shared])) }),
    });
  }

  function separate(row: Row, className?: string) {
    // Taking one class out of a pair leaves no group, so both are released.
    const released = className && row.classes.length > 2 ? [className] : row.classes;
    return save({ joined: Object.fromEntries(released.map((c) => [c, deleteField()])) });
  }

  function saveGuide(id: string | null, data: WalkingGuide) {
    setGuideNotice("");
    return save({ guides: { [id ?? crypto.randomUUID()]: data } });
  }

  function deleteGuide(guide: Guide) {
    if (!confirm(`למחוק את ${guide.name} מרשימת המדריכים ומהכיתות?`)) return;
    setGuideNotice("");
    const assignedTo = Object.keys(groups).filter((c) => groups[c]?.guideIds?.includes(guide.id));
    void save({
      guides: { [guide.id]: deleteField() },
      // An empty map would overwrite all the groups instead of merging into them.
      ...(assignedTo.length > 0 && {
        groups: Object.fromEntries(assignedTo.map((c) => [c, { guideIds: arrayRemove(guide.id) }])),
      }),
    });
  }

  async function importGuides() {
    setError("");
    setGuideNotice("");
    setImporting(true);
    try {
      const found = extractVavGuides(await getAppendix(tripId, "vav"));
      if (found.length === 0) {
        setGuideNotice("לא נמצאו מדריכים בטבלת השליטה.");
        return;
      }
      const changes: Record<string, WalkingGuide> = {};
      let added = 0;
      let updated = 0;
      for (const guide of found) {
        const known = guides.find((g) => normalizeName(g.name) === guide.name);
        if (!known) {
          changes[crypto.randomUUID()] = guide;
          added++;
        } else if (!known.phone && guide.phone) {
          changes[known.id] = { name: known.name, phone: guide.phone };
          updated++;
        }
      }
      if (added + updated === 0) {
        setGuideNotice("כל המדריכים מטבלת השליטה כבר ברשימה.");
        return;
      }
      if (await save({ guides: changes })) {
        setGuideNotice([
          added > 0 && `נוספו מטבלת השליטה: ${added}.`,
          updated > 0 && `הושלמו טלפונים: ${updated}.`,
        ].filter(Boolean).join(" "));
      }
    } catch (err) {
      console.error("Failed to import guides", err);
      setError("הייבוא נכשל. בדקו את החיבור ונסו שוב.");
    } finally {
      setImporting(false);
    }
  }

  function getHTML() {
    const rowsHTML = rows.map((row) => {
      const cells = columns.map((column) => {
        const people = walkersOf(row).filter((w) => columnOf(w) === column.key).map((w) => `
          <div style="display:inline-block;width:49%;vertical-align:top;box-sizing:border-box;padding:3px 0 3px 8px;page-break-inside:avoid;break-inside:avoid">
            <div>${esc(w.name)}${w.kind === "parent" ? " (הורה)" : ""}</div>
            ${w.phone ? `<div style="font-size:0.85em;color:#666"><span dir="ltr" style="display:inline-block">${esc(w.phone)}</span></div>` : ""}
          </div>`).join("");
        return `<td>${people || "—"}</td>`;
      }).join("");
      return `
        <tr style="page-break-inside:avoid;break-inside:avoid">
          <td style="font-weight:bold">${esc(row.label)}</td>
          <td style="text-align:center"><span dir="ltr">${studentCount(row)}</span></td>
          ${cells}
        </tr>`;
    }).join("");

    return `
      <div class="header">
        <div class="ministry">${esc([trip?.schoolName, trip?.name].filter(Boolean).join(" · "))}</div>
        <div class="title">חלוקת הליכה במסלולים</div>
      </div>
      <table>
        <thead><tr>
          <th style="width:15%">כיתה</th>
          <th style="width:11%;text-align:center">תלמידים</th>
          ${columns.map((c) => `<th style="width:37%">${c.title}</th>`).join("")}
        </tr></thead>
        <tbody>${rowsHTML}</tbody>
      </table>`;
  }

  return (
    <section className="min-w-0">
      <div className="mb-6 min-h-8">
        <h2 className="text-xl font-semibold text-foreground">חלוקת הליכה במסלולים</h2>
        <p className="text-sm text-muted-foreground mt-0.5">מי הולכים עם כל כיתה</p>
      </div>

      {error && !pickerRow && !joinClass && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}

      {!groupsLoading && (
        <GuidesSection
          guides={guides}
          importing={importing}
          notice={guideNotice}
          onImport={importGuides}
          onSave={saveGuide}
          onDelete={deleteGuide}
        />
      )}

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
                <th scope="col" className="px-4 py-2.5 text-right font-medium w-24 sm:w-28">כיתה</th>
                {columns.map((column) => (
                  <th key={column.key} scope="col" className="px-2 sm:px-4 py-2.5 text-right font-medium">{column.title}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => {
                const assigned = walkersOf(row);
                return (
                  <tr key={row.classes[0]}>
                    <th scope="row" className="px-4 py-3 text-right align-top font-normal">
                      <span className="block font-medium text-foreground">{row.label}</span>
                      <span className="block text-xs text-muted-foreground mt-0.5">
                        <span dir="ltr" className="inline-block">{studentCount(row)}</span> תלמידים
                      </span>
                      {classes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => { setError(""); setJoinClass(row.classes[0]); }}
                          aria-label={`הגדר עם מי הולכת ${row.label}`}
                          className="mt-1 block text-xs text-primary hover:underline"
                        >
                          {row.classes.length > 1 ? "שנה כיתות" : "הולכת עם…"}
                        </button>
                      )}
                      {row.classes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => separate(row)}
                          aria-label={`הפרד את ${row.label}`}
                          className="mt-1 block text-xs text-muted-foreground hover:text-destructive"
                        >
                          הפרד
                        </button>
                      )}
                    </th>
                    {columns.map((column) => {
                      const people = assigned.filter((w) => columnOf(w) === column.key);
                      return (
                        <td key={column.key} className="px-2 sm:px-4 py-3 align-top">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {people.length === 0 && (
                              <span className="text-xs text-muted-foreground">{column.empty}</span>
                            )}
                            {people.map((w) => (
                              <span
                                key={`${w.kind}-${w.id}`}
                                title={w.detail}
                                className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pr-2.5 pl-1 text-xs text-foreground"
                              >
                                {w.name}
                                {w.kind === "parent" && <span className="text-muted-foreground">הורה</span>}
                                <button
                                  type="button"
                                  onClick={() => toggle(row, w)}
                                  aria-label={`הסר את ${w.name} מ${row.label}`}
                                  className="w-5 h-5 rounded-full text-muted-foreground hover:text-destructive transition-colors"
                                >
                                  ×
                                </button>
                              </span>
                            ))}
                            <button
                              type="button"
                              onClick={() => { setError(""); setPicker({ className: row.classes[0], column: column.key }); }}
                              aria-label={`${column.addLabel} ל${row.label}`}
                              className="rounded-full border border-dashed border-border px-2.5 py-1 text-xs text-primary hover:bg-muted transition-colors"
                            >
                              + הוסף
                            </button>
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {!loading && classes.length > 0 && (
        <>
          {unassignedLists.map((list) => (
            <p key={list.title} className="mt-3 text-sm text-muted-foreground">
              <span className="font-medium text-foreground">{list.title}</span>{" "}
              {list.people.map((w) => w.name).join(", ")}
            </p>
          ))}
          <AppendixActions title="חלוקת הליכה במסלולים" getHTML={getHTML} />
        </>
      )}

      {joinClass && (
        <JoinDialog
          className={joinClass}
          rows={rows}
          error={error}
          onJoin={join}
          onSeparate={separate}
          onClose={() => setJoinClass(null)}
        />
      )}

      {picker && pickerRow && (
        <WalkerPicker
          row={pickerRow}
          rows={rows}
          column={picker.column}
          walkers={walkers.filter((w) => columnOf(w) === picker.column)}
          groups={groups}
          error={error}
          onToggle={toggle}
          onClose={() => setPicker(null)}
        />
      )}
    </section>
  );
}
