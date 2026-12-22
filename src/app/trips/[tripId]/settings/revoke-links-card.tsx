"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { authedFetch } from "@/lib/authed-fetch";
import { TRIP_LINK_KINDS, TRIP_LINK_LABELS, type TripLinkCounts } from "@/lib/trip-links";

function total(counts: TripLinkCounts) {
  return TRIP_LINK_KINDS.reduce((sum, kind) => sum + counts[kind], 0);
}

export function RevokeLinksCard() {
  const { tripId } = useParams<{ tripId: string }>();
  const path = `/api/trips/${tripId}/links`;
  const [counts, setCounts] = useState<TripLinkCounts | null>(null); // set while the dialog is open
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  async function openDialog() {
    setBusy(true);
    setStatus("");
    setError("");
    try {
      const res = await authedFetch<{ counts: TripLinkCounts }>(path);
      if (total(res.counts) === 0) setStatus("אין לינקים לביטול.");
      else setCounts(res.counts);
    } catch (e) {
      console.error("loading trip links failed:", e);
      setError("לא הצלחנו לטעון את הלינקים. נסו שוב.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    setBusy(true);
    setError("");
    try {
      const res = await authedFetch<{ counts: TripLinkCounts }>(path, undefined, "DELETE");
      setCounts(null);
      setStatus(`הלינקים בוטלו (${total(res.counts)}). אפשר ליצור לינקים חדשים בכל רגע.`);
    } catch (e) {
      console.error("revoking trip links failed:", e);
      setError("הביטול לא הושלם, וייתכן שחלק מהלינקים עדיין פעילים. נסו שוב.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base font-semibold">ביטול כל הלינקים</CardTitle>
        <CardDescription>
          בסוף הטיול כדאי לבטל את הלינקים שנשלחו למורים, לבודקי האוטובוסים ולשותפים.
          לינקים לחתימה וחיבורי טלגרם לא מתבטלים כאן.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Button type="button" variant="destructive" onClick={openDialog} disabled={busy}>
          {busy && !counts ? "טוען..." : "ביטול כל הלינקים"}
        </Button>
        {status && <p role="status" className="text-sm text-muted-foreground">{status}</p>}
        {error && !counts && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </CardContent>

      <Dialog open={counts !== null} onOpenChange={(open) => { if (!open && !busy) { setCounts(null); setError(""); } }}>
        <DialogContent className="sm:max-w-md" dir="rtl" showCloseButton={false}>
          <DialogHeader>
            <DialogTitle>לבטל את כל הלינקים?</DialogTitle>
          </DialogHeader>
          {counts && (
            <ul className="divide-y divide-border text-sm">
              {TRIP_LINK_KINDS.filter((kind) => counts[kind] > 0).map((kind) => (
                <li key={kind} className="flex justify-between py-1.5">
                  <span>{TRIP_LINK_LABELS[kind]}</span>
                  <span className="font-medium">{counts[kind]}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="space-y-2 text-sm text-muted-foreground">
            <p>המספרים כוללים גם לינקים שכבר פג תוקפם. אי אפשר לשחזר לינק שבוטל, אבל אפשר ליצור חדש.</p>
            <p>נתוני הטיול, עדכונים שכבר נשלחו ושותפים שכבר הצטרפו יישארו.</p>
            <p>מורים ששמרו את הדף לשימוש בלי קליטה יראו את הנתונים עד שיפתחו אותו עם חיבור לאינטרנט, או עד שיפוג תוקפו.</p>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button variant="outline" onClick={() => { setCounts(null); setError(""); }} disabled={busy}>חזרה</Button>
            <Button variant="destructive" onClick={revoke} disabled={busy}>
              {busy ? "מבטל..." : `ביטול ${counts ? total(counts) : ""} לינקים`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
