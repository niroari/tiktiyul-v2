"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { MessageTemplateEditor, fillTemplate, openWhatsApp, useMessageTemplate } from "@/components/message-editor";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { TeacherLink } from "@/lib/trip-view";

const DEFAULT_MESSAGE = `*כלי למחנכי כיתה {כיתה} בטיול "{טיול}"*
הקראת שמות, חלוקת חדרים וטבלת שליטה:
{קישור}

חשוב: פתח/י את הקישור פעם אחת לפני היציאה, במקום עם קליטה, והמתן/י לסימון "מוכן לשימוש בלי קליטה". אחר כך הוא יעבוד גם בלי קליטה.
מוסיפים למסך הבית? פתח/י פעם אחת גם משם.
הקישור אישי לכיתה ומכיל טלפונים של תלמידים. נא לא להעביר הלאה.`;

type Props = { tripId: string; tripName: string; classes: string[] };

function linkUrl(link: TeacherLink) {
  return `${window.location.origin}/teacher/${link.token}`;
}

export function TeacherToolCard({ tripId, tripName, classes }: Props) {
  const { user } = useAuth();
  const message = useMessageTemplate(tripId, "trip-view", DEFAULT_MESSAGE);
  const [links, setLinks] = useState<Record<string, TeacherLink> | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/trips/${tripId}/teacher-links`, {
          headers: { Authorization: `Bearer ${await user.getIdToken()}` },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as { links: TeacherLink[] };
        if (!cancelled) setLinks(Object.fromEntries(body.links.map((l) => [l.class, l])));
      } catch (e) {
        console.error("loading teacher links failed:", e);
        if (!cancelled) setError("לא הצלחנו לטעון את הקישורים. רענן/י את הדף כדי לנסות שוב.");
      }
    })();
    return () => { cancelled = true; };
  }, [user, tripId]);

  async function createLinks(forClasses: string[]) {
    if (!user) return;
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/trips/${tripId}/teacher-links`, {
        method: "POST",
        headers: { Authorization: `Bearer ${await user.getIdToken()}`, "Content-Type": "application/json" },
        body: JSON.stringify({ classes: forClasses }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = (await res.json()) as { links: TeacherLink[] };
      setLinks((prev) => ({ ...prev, ...Object.fromEntries(body.links.map((l) => [l.class, l])) }));
    } catch (e) {
      console.error("creating teacher links failed:", e);
      setError("לא הצלחנו ליצור קישור. נסה/י שוב.");
    } finally {
      setBusy(false);
    }
  }

  function renew(className: string) {
    if (window.confirm(`ליצור קישור חדש לכיתה ${className}? הקישור הקודם יפסיק לעבוד.`)) createLinks([className]);
  }

  async function copy(link: TeacherLink) {
    await navigator.clipboard.writeText(linkUrl(link));
    setCopied(link.class);
    setTimeout(() => setCopied(null), 2000);
  }

  function values(link: TeacherLink) {
    return { כיתה: link.class, טיול: tripName, קישור: linkUrl(link) };
  }

  const ready = classes.filter((c) => links?.[c]);
  const withoutLink = links ? classes.filter((c) => !links[c]) : [];

  return (
    <section className="bg-white rounded-[var(--radius)] border border-border shadow-[var(--shadow-card)] p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">כלי למחנכים בטיול</h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            קישור לכל כיתה: הקראת שמות, חדרים וטבלת שליטה. לצפייה בלבד, גם בלי קליטה.
          </p>
        </div>
        <Button onClick={() => setOpen(true)} disabled={classes.length === 0 || !links}>שליחה למחנכים</Button>
      </div>

      {classes.length === 0 ? (
        <p className="text-xs text-muted-foreground mt-3">כדי ליצור קישורים צריך קודם לייבא את רשימת התלמידים.</p>
      ) : links && (
        <div className="flex flex-wrap items-center gap-2 mt-3">
          {classes.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setOpen(true)}
              aria-label={`כיתה ${c}: ${links[c] ? "יש קישור" : "אין עדיין קישור"}`}
              className={`text-xs rounded-full border px-2.5 py-1 transition-colors hover:border-primary/40 ${
                links[c] ? "bg-green-50 border-green-200 text-green-700" : "bg-muted/40 border-border text-muted-foreground"
              }`}
            >
              {c}{links[c] && " ✓"}
            </button>
          ))}
          <span className="text-xs text-muted-foreground">{ready.length} מתוך {classes.length} קישורים מוכנים</span>
        </div>
      )}
      {error && !open && <p role="alert" className="text-xs text-destructive mt-3">{error}</p>}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto" dir="rtl" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>כלי למחנכים: קישור לכל כיתה</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            כל קישור מציג את תלמידי הכיתה והטלפונים שלהם, ולכן כדאי לשלוח אותו רק למחנכי הכיתה.
            הוא פעיל עד שבוע אחרי סוף הטיול.
          </p>

          {ready.length > 0 && links && (
            <MessageTemplateEditor message={message} values={values(links[ready[0]])} description="עריכה אחת לכל הכיתות." rows={7} />
          )}
          {withoutLink.length > 1 && (
            <Button variant="outline" onClick={() => createLinks(withoutLink)} disabled={busy}>
              {busy ? "יוצר קישורים..." : `יצירת קישורים ל-${withoutLink.length} כיתות`}
            </Button>
          )}

          <ul className="space-y-2">
            {classes.map((c) => {
              const link = links?.[c];
              return (
                <li key={c} className="flex items-center gap-1 border border-border rounded-[var(--radius-sm)] ps-3 pe-1.5 py-1.5">
                  <span className="text-sm font-medium flex-1">כיתה {c}</span>
                  {link ? (
                    <>
                      <Button size="sm" onClick={() => openWhatsApp(fillTemplate(message.template, values(link)))}>וואטסאפ</Button>
                      <Button size="sm" variant="ghost" onClick={() => copy(link)}>{copied === c ? "הועתק ✓" : "העתקה"}</Button>
                      <Button size="sm" variant="ghost" onClick={() => window.open(linkUrl(link), "_blank", "noopener")}>צפייה</Button>
                      <Button size="sm" variant="ghost" onClick={() => renew(c)} disabled={busy} className="text-muted-foreground">חידוש</Button>
                    </>
                  ) : (
                    <Button size="sm" variant="ghost" className="text-primary" onClick={() => createLinks([c])} disabled={busy}>יצירת קישור</Button>
                  )}
                </li>
              );
            })}
          </ul>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>סגירה</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
