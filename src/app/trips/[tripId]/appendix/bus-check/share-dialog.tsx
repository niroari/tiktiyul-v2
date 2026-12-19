"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { MessageTemplateEditor, fillTemplate, openWhatsApp, useMessageTemplate } from "@/components/message-editor";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { authedFetch } from "@/lib/authed-fetch";

const DEFAULT_MESSAGE = `*בדיקת אוטובוסים לפני היציאה: {טיול}*
אשמח לעזרתך בבדיקת האוטובוסים. פתח/י את הקישור, בחר/י אוטובוס פנוי ומלא/י את הבדיקה:
{קישור}

אפשר לראות בקישור איזה אוטובוס כבר בבדיקה ומה כבר נחתם.`;

type Props = { tripId: string; tripName: string; hasBuses: boolean };

/** Button and dialog for sending the inspector link, one per trip. */
export function ShareBusCheck({ tripId, tripName, hasBuses }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>שליחה לבודק/ת נוסף/ת</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-lg max-h-[92vh] overflow-y-auto" dir="rtl" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>בדיקת אוטובוסים במקביל</DialogTitle>
          </DialogHeader>
          {hasBuses
            ? <Body tripId={tripId} tripName={tripName} />
            : <p className="text-sm text-muted-foreground">כדי לשלוח קישור צריך קודם להוסיף אוטובוסים, או לייבא אותם מטבלת השליטה.</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>סגירה</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Body({ tripId, tripName }: Pick<Props, "tripId" | "tripName">) {
  const { user } = useAuth();
  const message = useMessageTemplate(tripId, "bus-check", DEFAULT_MESSAGE);
  const [token, setToken] = useState<string | null | undefined>(undefined); // undefined while loading
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const path = `/api/trips/${tripId}/bus-check-link`;

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    authedFetch<{ token: string | null }>(path)
      .then((res) => { if (!cancelled) setToken(res.token); })
      .catch((e) => {
        console.error("loading bus check link failed:", e);
        if (!cancelled) setError("לא הצלחנו לטעון את הקישור. סגור/י את החלון ופתח/י אותו שוב.");
      });
    return () => { cancelled = true; };
  }, [user, path]);

  async function create() {
    setBusy(true);
    setError("");
    try {
      setToken((await authedFetch<{ token: string }>(path, {})).token);
    } catch (e) {
      console.error("creating bus check link failed:", e);
      setError("לא הצלחנו ליצור קישור. נסה/י שוב.");
    } finally {
      setBusy(false);
    }
  }

  const url = token ? `${window.location.origin}/bus-check/${token}` : "";
  const values = { טיול: tripName, קישור: url };

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function renew() {
    if (window.confirm("ליצור קישור חדש? הקישור הקודם יפסיק לעבוד.")) create();
  }

  return (
    <>
      <p className="text-sm text-muted-foreground">
        מי שמקבל/ת את הקישור ממלא/ת בדיקות וחותם/ת בלי להתחבר לאתר, והכול מופיע כאן מיד.
        אין בו גישה לשום תוכן אחר בטיול. אפשר לשלוח אותו לכמה בודקים.
      </p>
      {token === undefined && !error && <p className="text-sm text-muted-foreground">טוען...</p>}
      {token === null && (
        <Button onClick={create} disabled={busy}>{busy ? "יוצר קישור..." : "יצירת קישור"}</Button>
      )}
      {token && (
        <>
          <MessageTemplateEditor message={message} values={values} description="אפשר לערוך את הנוסח." rows={6} />
          <div className="flex flex-wrap items-center gap-1">
            <Button onClick={() => openWhatsApp(fillTemplate(message.template, values))}>וואטסאפ</Button>
            <Button variant="ghost" onClick={copy}>{copied ? "הועתק ✓" : "העתקה"}</Button>
            <Button variant="ghost" onClick={() => window.open(url, "_blank", "noopener")}>צפייה</Button>
            <Button variant="ghost" onClick={renew} disabled={busy} className="text-muted-foreground">חידוש</Button>
          </div>
        </>
      )}
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </>
  );
}
