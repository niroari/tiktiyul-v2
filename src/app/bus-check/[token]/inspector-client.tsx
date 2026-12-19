"use client";

import { useState } from "react";
import { useParams, useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, Pencil, RefreshCw } from "lucide-react";
import { Field } from "@/components/bus-check/bus-form";
import { failedCount, unmarkedCount } from "@/lib/bus-check";
import { BusScreen } from "./bus-screen";
import { useInspection, type InspectionBus, type Inspector } from "./use-inspection";

function Message({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <main dir="rtl" className="min-h-dvh bg-muted flex items-center justify-center p-6">
      <div className="bg-card border border-border rounded-xl p-8 text-center space-y-3 max-w-sm">
        <h1 className="text-base font-bold text-foreground">{title}</h1>
        <div className="text-sm text-muted-foreground space-y-3">{children}</div>
      </div>
    </main>
  );
}

function InspectorDetails({ me, onSave }: { me: Inspector | null; onSave: (details: Omit<Inspector, "device">) => void }) {
  const [name, setName] = useState(me?.name ?? "");
  const [role, setRole] = useState(me?.role ?? "");
  const [phone, setPhone] = useState(me?.phone ?? "");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) onSave({ name: name.trim(), role: role.trim(), phone: phone.trim() });
      }}
      className="bg-card border border-border rounded-xl p-5 space-y-4"
    >
      <div>
        <h2 className="text-base font-bold">מי בודק/ת?</h2>
        <p className="text-sm text-muted-foreground mt-1">הפרטים יופיעו בטופס של כל אוטובוס שתבדוק/י, ויישמרו בטלפון הזה.</p>
      </div>
      <Field large label="שם מלא" value={name} onChange={setName} />
      <Field large label="תפקיד" value={role} onChange={setRole} placeholder="לדוגמה: מחנך/ת" />
      <Field large label="טלפון" type="tel" ltr value={phone} onChange={setPhone} />
      <button type="submit" disabled={!name.trim()} className="w-full min-h-12 rounded-lg bg-primary text-primary-foreground font-medium disabled:opacity-50">
        המשך לרשימת האוטובוסים
      </button>
    </form>
  );
}

function stateOf(bus: InspectionBus): { text: string; tone: string } {
  if (bus.conflict) return { text: "נדרשת החלטה", tone: "bg-amber-100 text-amber-900" };
  if (bus.signed) return { text: bus.mine ? "✓ חתמת" : `✓ נחתם${bus.inspectorName ? ` ע"י ${bus.inspectorName}` : ""}`, tone: "bg-green-100 text-green-800" };
  if (bus.mine) return { text: "בבדיקה אצלך", tone: "bg-primary text-primary-foreground" };
  if (bus.claimedBy) return { text: `בבדיקה אצל ${bus.claimedBy}`, tone: "bg-muted text-foreground" };
  return { text: "פנוי", tone: "border border-border text-muted-foreground" };
}

function BusList({ buses, onOpen }: { buses: InspectionBus[]; onOpen: (bus: InspectionBus) => void }) {
  if (buses.length === 0) {
    return <p className="bg-card border border-border rounded-xl p-8 text-center text-sm text-muted-foreground">אין עדיין אוטובוסים ברשימה. הם יופיעו כאן ברגע שאחראי/ת הטיול יוסיף/תוסיף אותם.</p>;
  }
  return (
    <ul className="space-y-3">
      {buses.map((bus, i) => {
        const state = stateOf(bus);
        const fails = failedCount(bus);
        const left = unmarkedCount(bus);
        return (
          <li key={bus.id}>
            <button type="button" onClick={() => onOpen(bus)} className="w-full text-start bg-card border border-border rounded-xl p-4 flex items-center gap-3 hover:border-primary/40">
              <span className="flex-1 min-w-0 space-y-1.5">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-bold">אוטובוס {bus.busNum || i + 1}</span>
                  <span className={`text-xs rounded-full px-2.5 py-0.5 ${state.tone}`}>{state.text}</span>
                  {fails > 0 && <span className="text-xs font-medium rounded-full bg-red-100 text-red-800 px-2.5 py-0.5">{fails === 1 ? "ליקוי אחד" : `${fails} ליקויים`}</span>}
                </span>
                {bus.gradeClass && <span className="block text-sm text-muted-foreground">{bus.gradeClass}</span>}
                {!bus.signed && bus.claimedBy && (
                  <span className="block text-xs text-muted-foreground">{left === 0 ? "כל הסעיפים סומנו, חסרה חתימה" : left === 1 ? "נשאר סעיף אחד לסמן" : `נשארו ${left} סעיפים לסמן`}</span>
                )}
                {bus.unsent && !bus.conflict && <span className="block text-xs text-amber-800">יש שינויים שעוד לא נשלחו</span>}
              </span>
              <ChevronLeft className="size-5 text-muted-foreground flex-shrink-0" aria-hidden />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function InspectorClient() {
  const { token } = useParams<{ token: string }>();
  const openId = useSearchParams().get("bus");
  const inspection = useInspection(token);
  const { hydrated, me, view, buses, problem, offline, loading, unsentCount, conflictCount } = inspection;
  const [editingMe, setEditingMe] = useState(false);

  // In the address, so the phone's back button returns to the list.
  function show(busId: string | null) {
    window.history.pushState(null, "", busId ? `?bus=${encodeURIComponent(busId)}` : window.location.pathname);
    window.scrollTo(0, 0);
  }

  if (problem === "invalid") return <Message title="הקישור אינו תקף">ייתכן שנשלח קישור חדש במקומו. בקש/י את הקישור העדכני מאחראי/ת הטיול.</Message>;
  if (problem === "expired") return <Message title="פג תוקף הקישור">בקש/י קישור חדש מאחראי/ת הטיול.</Message>;
  if (!hydrated || (!view && loading)) return <Message title="טוען את רשימת האוטובוסים..." />;
  if (!view) {
    return (
      <Message title="לא הצלחנו לטעון את הרשימה">
        <p>בדוק/י את הקליטה ונסה/י שוב.</p>
        <button type="button" onClick={inspection.refresh} className="min-h-11 px-5 rounded-lg bg-primary text-primary-foreground font-medium">נסה/י שוב</button>
      </Message>
    );
  }

  const askDetails = !me || editingMe;
  const open = askDetails ? undefined : buses.find((b) => b.id === openId);

  function openBus(bus: InspectionBus) {
    if (!bus.signed && !bus.claimedBy && !bus.conflict) inspection.start(bus.id);
    show(bus.id);
  }

  function closeBus(bus: InspectionBus) {
    // Opened but nothing marked: leave it free for someone else.
    if (bus.mine && !bus.signed && !bus.conflict && unmarkedCount(bus) === bus.checks.length + 1) inspection.release(bus.id);
    show(null);
  }

  return (
    <div dir="rtl" className="min-h-dvh bg-muted text-foreground">
      <header className="sticky top-0 z-20 bg-[#1b4332] text-white pt-[env(safe-area-inset-top)]">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-2">
          {open && (
            <button type="button" onClick={() => closeBus(open)} aria-label="חזרה לרשימה" className="size-11 -my-1 -ms-2 flex items-center justify-center rounded-lg hover:bg-white/10">
              <ChevronRight className="size-6" aria-hidden />
            </button>
          )}
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-bold truncate">{open ? `אוטובוס ${open.busNum || buses.indexOf(open) + 1}` : "בדיקת אוטובוסים"}</h1>
            <p className="text-xs text-white/75 truncate">{open?.gradeClass || view.tripName}</p>
          </div>
          {!open && (
            <button type="button" onClick={inspection.refresh} aria-label="רענון" className="size-11 -my-1 flex items-center justify-center rounded-lg hover:bg-white/10">
              <RefreshCw className="size-5" aria-hidden />
            </button>
          )}
        </div>
        <p role="status" className={`text-xs px-4 py-1.5 text-center ${offline ? "bg-amber-300 text-amber-950 font-medium" : "bg-black/20 text-white/90"}`}>
          {offline
            ? unsentCount > 0 ? "אין חיבור. השינויים שמורים בטלפון ויישלחו כשהחיבור יחזור" : "אין חיבור. ייתכן שהרשימה אינה מעודכנת"
            : unsentCount > 0 ? "שולח..." : conflictCount > 0 ? "יש סימונים שלא נשלחו ומחכים להחלטה שלך" : "הכול נשמר ומעודכן"}
        </p>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-4 pb-[calc(2rem+env(safe-area-inset-bottom))] space-y-4">
        {askDetails ? (
          <InspectorDetails me={me} onSave={(details) => { inspection.saveMe(details); setEditingMe(false); }} />
        ) : open ? (
          <BusScreen key={open.id} bus={open} inspection={inspection} onClose={() => closeBus(open)} />
        ) : (
          <>
            <button type="button" onClick={() => setEditingMe(true)} className="min-h-11 flex items-center gap-2 text-sm text-muted-foreground">
              בודק/ת: <span className="font-medium text-foreground">{me.name}</span>
              <Pencil className="size-4" aria-hidden /> <span className="sr-only">עריכת הפרטים</span>
            </button>
            <BusList buses={buses} onOpen={openBus} />
          </>
        )}
      </main>
    </div>
  );
}
