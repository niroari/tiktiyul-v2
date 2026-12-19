"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { BedDouble, BusFront, ListChecks, RefreshCw } from "lucide-react";
import { BusesTab } from "./buses-tab";
import { RollCallTab } from "./roll-call-tab";
import { RoomsTab } from "./rooms-tab";
import { formatWhen } from "./shared";
import { useTripView } from "./use-trip-view";

const TABS = [
  { id: "roll",  label: "הקראת שמות",  Icon: ListChecks },
  { id: "rooms", label: "חדרים",       Icon: BedDouble },
  { id: "buses", label: "טבלת שליטה",  Icon: BusFront },
] as const;

type TabId = (typeof TABS)[number]["id"];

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

export function TeacherClient() {
  const { token } = useParams<{ token: string }>();
  const { hydrated, snapshot, problem, failed, refreshing, offlineReady, refresh } = useTripView(token);
  const [tab, setTab] = useState<TabId>("roll");

  if (problem === "invalid") {
    return <Message title="הקישור אינו תקף">ייתכן שנשלח קישור חדש במקומו. בקש/י את הקישור העדכני מאחראי/ת הטיול.</Message>;
  }
  if (problem === "expired") {
    return <Message title="פג תוקף הקישור">הקישור פעיל עד שבוע אחרי סוף הטיול.</Message>;
  }
  if (!snapshot) {
    if (!hydrated || refreshing) return <Message title="טוען את נתוני הטיול..." />;
    return (
      <Message title="לא הצלחנו לטעון את הנתונים">
        <p>בפעם הראשונה צריך לפתוח את הקישור במקום עם קליטה. אחר כך הוא יעבוד גם בלעדיה.</p>
        <button type="button" onClick={refresh} className="min-h-11 px-5 rounded-lg bg-primary text-primary-foreground font-medium">
          נסה/י שוב
        </button>
      </Message>
    );
  }

  const { data, fetchedAt } = snapshot;

  return (
    <div dir="rtl" className="min-h-dvh bg-muted text-foreground">
      <header className="sticky top-0 z-20 bg-[#1b4332] text-white pt-[env(safe-area-inset-top)]">
        <div className="max-w-2xl mx-auto px-4 py-3 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-bold truncate">כיתה {data.class}</h1>
            <p className="text-xs text-white/75 truncate">{data.tripName}</p>
          </div>
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            aria-label="רענון הנתונים"
            className="size-11 -my-1 flex items-center justify-center rounded-lg hover:bg-white/10 disabled:opacity-60"
          >
            <RefreshCw className={`size-5 ${refreshing ? "animate-spin motion-reduce:animate-none" : ""}`} aria-hidden />
          </button>
        </div>
        <p
          role="status"
          className={`text-xs px-4 py-1.5 text-center ${failed ? "bg-amber-300 text-amber-950 font-medium" : "bg-black/20 text-white/90"}`}
        >
          {failed
            ? `אין חיבור. מוצגים הנתונים מ-${formatWhen(fetchedAt)}`
            : `עודכן ${formatWhen(fetchedAt)}${offlineReady ? " · ✓ מוכן לשימוש בלי קליטה" : ""}`}
        </p>
      </header>

      <main className="max-w-2xl mx-auto px-4 pt-4 pb-44">
        {tab === "roll"  && <RollCallTab token={token} data={data} />}
        {tab === "rooms" && <RoomsTab data={data} />}
        {tab === "buses" && <BusesTab data={data} />}
      </main>

      <nav aria-label="מסכים" className="fixed bottom-0 inset-x-0 z-20 bg-card border-t border-border pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-2xl mx-auto grid grid-cols-3">
          {TABS.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => { setTab(id); window.scrollTo(0, 0); }}
              aria-current={tab === id ? "page" : undefined}
              className={`h-16 flex flex-col items-center justify-center gap-1 text-xs ${
                tab === id ? "text-primary font-bold" : "text-muted-foreground"
              }`}
            >
              <Icon className="size-6" aria-hidden />
              {label}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
