"use client";

import { useEffect, useState } from "react";
import { Check, Share2 } from "lucide-react";
import { openWhatsApp } from "@/components/message-editor";
import { isOnTripDay, type TripViewData, type ViewStudent } from "@/lib/trip-view";
import { useLocalJson } from "@/lib/local-json";
import { CallLink, Choice, currentTripDay, DayPicker, Empty, formatWhen, fullName, Warning } from "./shared";
import { storageKey } from "./use-trip-view";

const STALE_MS = 2 * 60 * 60_000; // older marks say nothing about who is here now
const HISTORY_LIMIT = 50;

type Marks = Record<string, { startedAt: number; ids: string[] }>; // by group key
type CheckResult = { id: string; at: number; key: string; label: string; total: number; presentIds: string[]; missing: string[] };

type Group = {
  key: string;
  name: string;
  sections: { label: string; students: ViewStudent[] }[];
  notToday: number;
  warnings: string[];
};

/** Current time, kept fresh when the phone comes back from standby. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const update = () => setNow(Date.now());
    const timer = setInterval(update, 60_000);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return now;
}

function startMarks(ids: string[], startedAt = Date.now()) {
  return { startedAt, ids };
}

function createResult(result: Omit<CheckResult, "id" | "at">): CheckResult {
  return { id: crypto.randomUUID(), at: Date.now(), ...result };
}

/** The class itself, plus every bus it rides on the chosen day. */
function groupsForDay(data: TripViewData, day: number): Group[] {
  const pick = (ids: string[]) => ids.map((id) => data.students[id]).filter(Boolean);
  const build = (id: string, name: string, sections: { label: string; ids: string[] }[], warnings: string[]): Group => {
    const all = sections.map((s) => ({ label: s.label, students: pick(s.ids) }));
    const today = all.map((s) => ({ ...s, students: s.students.filter((st) => isOnTripDay(st, day)) }));
    const count = (list: typeof all) => list.reduce((n, s) => n + s.students.length, 0);
    return {
      key: `${id}:day${day}`,
      name,
      sections: today.filter((s) => s.students.length > 0),
      notToday: count(all) - count(today),
      warnings,
    };
  };

  const groups = [build("class", `כיתה ${data.class}`, [{ label: data.class, ids: data.classStudentIds }], [])];

  // The control table may cover fewer days than the trip; its last day then applies to the rest.
  const table = data.days[Math.min(day, data.days.length) - 1];
  if (!table) return groups;
  const notOnBus = pick(table.notOnBus).filter((s) => isOnTripDay(s, day)).map(fullName);
  for (const bus of table.buses.filter((b) => b.mine)) {
    const warnings: string[] = [];
    if (bus.unnamedGroups?.length) {
      warnings.push(`חסרים שמות ברשימה של ${bus.unnamedGroups.join(", ")}. אל תסתמכו עליה לבדיקת נוכחות באוטובוס.`);
    }
    if (notOnBus.length > 0) {
      warnings.push(`תלמידים מהכיתה שלא מופיעים באף אוטובוס (${notOnBus.length}): ${notOnBus.join(", ")}`);
    }
    const isMine = (g: { studentIds: string[] }) => Number(data.students[g.studentIds[0]]?.class === data.class);
    const sections = [...(bus.roster ?? [])].sort((a, b) => isMine(b) - isMine(a)).map((g) => ({ label: g.label, ids: g.studentIds }));
    groups.push(build(`bus-${bus.id}`, `אוטובוס ${bus.number}`, sections, warnings));
  }
  return groups;
}

function summaryText(result: CheckResult, tripName: string) {
  const lines = [`*בדיקת נוכחות: ${result.label}*`, `${tripName} · ${formatWhen(result.at)}`, `נוכחים: ${result.presentIds.length} מתוך ${result.total}`];
  if (result.missing.length === 0) lines.push("כולם נמצאים ✓");
  else lines.push(`חסרים (${result.missing.length}):`, ...result.missing.map((name) => `• ${name}`));
  return lines.join("\n");
}

async function share(text: string) {
  // The share sheet also works without a connection; WhatsApp sends once it is back.
  if (!navigator.share) return openWhatsApp(text);
  try {
    await navigator.share({ text });
  } catch (e) {
    if ((e as DOMException).name !== "AbortError") openWhatsApp(text);
  }
}

function StudentRow({ student, present, onToggle }: { student: ViewStudent; present: boolean; onToggle: () => void }) {
  return (
    <li className="flex items-center gap-1 pe-2">
      <button
        type="button"
        onClick={onToggle}
        aria-pressed={present}
        className="min-h-14 flex-1 min-w-0 flex items-center gap-3 ps-4 py-2 text-right touch-manipulation"
      >
        <span
          className={`size-7 rounded-full border-2 flex items-center justify-center flex-shrink-0 ${
            present ? "bg-green-600 border-green-600 text-white" : "border-muted-foreground/50"
          }`}
        >
          {present && <Check className="size-5" strokeWidth={3} aria-hidden />}
        </span>
        <span className={`text-lg leading-tight ${present ? "text-muted-foreground" : "font-bold text-foreground"}`}>
          {fullName(student)}
        </span>
      </button>
      {student.phone && <CallLink phone={student.phone} name={fullName(student)} />}
    </li>
  );
}

function ResultCard({ result, tripName, onResume }: { result: CheckResult; tripName: string; onResume?: () => void }) {
  const complete = result.missing.length === 0;
  return (
    <section className={`bg-card rounded-xl border-2 p-4 space-y-3 ${complete ? "border-green-600" : "border-amber-400"}`}>
      <div>
        <p className="text-xs text-muted-foreground">בדיקה אחרונה · {formatWhen(result.at)}</p>
        <p className="text-lg font-bold">
          {complete ? `כל ה-${result.total} נמצאים ✓` : `נוכחים ${result.presentIds.length} מתוך ${result.total}`}
        </p>
        {!complete && <p className="text-sm mt-1">חסרים: {result.missing.join(", ")}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => share(summaryText(result, tripName))}
          className="min-h-11 px-4 rounded-lg border border-border flex items-center gap-2 text-sm font-medium"
        >
          <Share2 className="size-4" aria-hidden />
          שיתוף סיכום
        </button>
        {onResume && (
          <button type="button" onClick={onResume} className="min-h-11 px-4 rounded-lg text-sm text-primary font-medium">
            המשך הבדיקה הזו
          </button>
        )}
      </div>
    </section>
  );
}

function History({ history, tripName }: { history: CheckResult[]; tripName: string }) {
  if (history.length === 0) return null;
  return (
    <details className="bg-card border border-border rounded-xl">
      <summary className="min-h-12 px-4 flex items-center cursor-pointer text-sm font-medium">בדיקות קודמות ({history.length})</summary>
      <ul className="divide-y divide-border border-t border-border">
        {history.map((r) => (
          <li key={r.id} className="ps-4 pe-2 py-2 flex items-center gap-2 text-sm">
            <div className="flex-1 min-w-0">
              <p>{formatWhen(r.at)} · {r.label} · <span className="font-bold">{r.presentIds.length}/{r.total}</span></p>
              {r.missing.length > 0 && <p className="text-xs text-muted-foreground mt-0.5">חסרים: {r.missing.join(", ")}</p>}
            </div>
            <button
              type="button"
              onClick={() => share(summaryText(r, tripName))}
              aria-label={`שיתוף הבדיקה מ-${formatWhen(r.at)}`}
              className="size-11 flex items-center justify-center text-primary flex-shrink-0"
            >
              <Share2 className="size-4" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function RollCallTab({ token, data }: { token: string; data: TripViewData }) {
  const [storedMarks, setMarks] = useLocalJson<Marks>(storageKey.marks(token));
  const [storedHistory, setHistory] = useLocalJson<CheckResult[]>(storageKey.history(token));
  const [day, setDay] = useState(() => currentTripDay(data));
  const [groupKey, setGroupKey] = useState<string | null>(null);
  const [onlyMissing, setOnlyMissing] = useState(false);
  const now = useNow();

  const marks = storedMarks ?? {};
  const history = storedHistory ?? [];
  const groups = groupsForDay(data, day);
  const group = groups.find((g) => g.key === groupKey) ?? groups[0];

  const students = group.sections.flatMap((s) => s.students);
  const current = marks[group.key];
  const presentIds = new Set(current?.ids);
  const missing = students.filter((s) => !presentIds.has(s.id));
  const presentCount = students.length - missing.length;
  const label = data.dayCount > 1 ? `${group.name}, יום ${day}` : group.name;
  const last = current ? undefined : history.find((r) => r.key === group.key);

  function setGroupMarks(value: Marks[string] | null) {
    const next = { ...marks };
    if (value && value.ids.length > 0) next[group.key] = value;
    else delete next[group.key];
    setMarks(next);
  }

  function toggle(id: string) {
    const ids = presentIds.has(id) ? [...presentIds].filter((x) => x !== id) : [...presentIds, id];
    setGroupMarks(startMarks(ids, current?.startedAt));
  }

  function reset() {
    if (window.confirm("למחוק את הסימונים ולהתחיל מחדש?")) setGroupMarks(null);
  }

  function finish() {
    const result = createResult({
      key: group.key,
      label,
      total: students.length,
      presentIds: students.filter((s) => presentIds.has(s.id)).map((s) => s.id),
      missing: missing.map((s) => (s.class === data.class ? fullName(s) : `${fullName(s)} (${s.class})`)),
    });
    setHistory([result, ...history].slice(0, HISTORY_LIMIT));
    setGroupMarks(null);
    setOnlyMissing(false);
    window.scrollTo(0, 0);
  }

  function resume(result: CheckResult) {
    setGroupMarks(startMarks(result.presentIds));
    setHistory(history.filter((r) => r.id !== result.id));
  }

  return (
    <div className="space-y-4">
      <DayPicker
        days={Array.from({ length: data.dayCount }, (_, i) => ({ value: i + 1, label: `יום ${i + 1}` }))}
        value={day}
        onChange={(d) => { setDay(d); setGroupKey(null); }}
      />
      {groups.length > 1 && (
        <div role="group" aria-label="את מי בודקים" className="flex gap-2 overflow-x-auto">
          {groups.map((g) => (
            <Choice key={g.key} selected={g.key === group.key} onClick={() => setGroupKey(g.key)}>{g.name}</Choice>
          ))}
        </div>
      )}

      {group.warnings.map((w) => <Warning key={w}>{w}</Warning>)}
      {current && now - current.startedAt > STALE_MS && (
        <Warning>
          הסימונים האלה מבדיקה שהתחילה ב-{formatWhen(current.startedAt)} ולא הסתיימה.{" "}
          <button type="button" onClick={reset} className="underline font-bold min-h-11">להתחיל מחדש</button>
        </Warning>
      )}
      {last && <ResultCard result={last} tripName={data.tripName} onResume={last.missing.length > 0 && now - last.at < STALE_MS ? () => resume(last) : undefined} />}

      {students.length === 0 ? (
        <Empty>אין שמות להקראה ברשימה הזו.</Empty>
      ) : (
        <>
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              לחיצה על שם מסמנת נוכח/ת.
              {group.notToday > 0 && ` לא ברשימה, כי לא משתתפים ביום הזה: ${group.notToday}.`}
            </p>
            <label className="min-h-11 flex items-center gap-2 text-sm whitespace-nowrap cursor-pointer">
              <input type="checkbox" checked={onlyMissing} onChange={(e) => setOnlyMissing(e.target.checked)} className="size-5 accent-primary" />
              רק מי שחסר
            </label>
          </div>

          {onlyMissing && missing.length === 0 && <Empty>כולם סומנו ✓</Empty>}
          {group.sections.map((section) => {
            const visible = onlyMissing ? section.students.filter((s) => !presentIds.has(s.id)) : section.students;
            if (visible.length === 0) return null;
            return (
              <section key={section.label}>
                {group.sections.length > 1 && <h2 className="text-sm font-bold text-muted-foreground px-1 pb-1.5">{section.label}</h2>}
                <ul className="bg-card border border-border rounded-xl divide-y divide-border overflow-hidden">
                  {visible.map((s) => (
                    <StudentRow key={s.id} student={s} present={presentIds.has(s.id)} onToggle={() => toggle(s.id)} />
                  ))}
                </ul>
              </section>
            );
          })}
        </>
      )}

      <History history={history} tripName={data.tripName} />

      {students.length > 0 && (
        <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-10 bg-card border-t border-border">
          <div className="max-w-2xl mx-auto px-4 py-2.5 flex items-center gap-3">
            <p aria-live="polite" className="flex-1">
              <span className="text-2xl font-bold tabular-nums">{presentCount}</span>
              <span className="text-muted-foreground">
                {" "}מתוך {students.length}{current && missing.length > 0 ? ` · חסרים ${missing.length}` : ""}
              </span>
            </p>
            {current && (
              <button type="button" onClick={reset} className="min-h-11 px-3 text-sm text-muted-foreground">איפוס</button>
            )}
            <button
              type="button"
              onClick={finish}
              disabled={presentCount === 0}
              className="min-h-11 px-5 rounded-lg bg-primary text-primary-foreground font-bold disabled:opacity-40"
            >
              סיום בדיקה
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
