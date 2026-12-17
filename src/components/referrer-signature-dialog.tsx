"use client";

import { useRef, useState } from "react";
import { createSignatureRequest, sigDocId, submitSignature } from "@/lib/firestore/signatures";
import { SignatureCanvas, type SignatureCanvasHandle } from "@/components/signature-canvas";
import { RemoteSignature } from "@/components/remote-signature";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

export const REFERRER_SIG_ROLE = "insurance_referrer";
const ROLE_NAME = "נותן/ת ההפניה";

type Props = {
  open:           boolean;
  onOpenChange:   (open: boolean) => void;
  tripId:         string;
  tripName:       string;
  schoolName:     string;
  referrerName:   string;
  signature:      string | null; // current referrer's signature, if signed
  previousSigner: string | null; // set when the saved signature belongs to a referrer who was replaced
  getPreviewHTML: () => string;
};

// The dialog unmounts its content on close, so the body's state resets on every open.
export function ReferrerSignatureDialog({ open, onOpenChange, ...props }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[85vh] overflow-y-auto" dir="rtl">
        <DialogHeader>
          <DialogTitle className="pr-8">חתימת נותן ההפניה</DialogTitle>
          <DialogDescription>
            חתימה אחת של {props.referrerName} תופיע על גבי החותמת בטופסי הביטוח של כל ההורים בטיול.
          </DialogDescription>
        </DialogHeader>
        <Body {...props} onSaved={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function Body({ tripId, tripName, schoolName, referrerName, signature, previousSigner, getPreviewHTML, onSaved }: Omit<Props, "open" | "onOpenChange"> & { onSaved: () => void }) {
  const canvasRef = useRef<SignatureCanvasHandle>(null);
  const [replacing, setReplacing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function saveHere() {
    const canvas = canvasRef.current;
    if (!canvas || canvas.isEmpty()) { setError("נא לחתום לפני השמירה"); return; }
    setError("");
    setSaving(true);
    try {
      const docId = sigDocId(tripId, REFERRER_SIG_ROLE);
      const dataUrl = canvas.toDataURL();
      await createSignatureRequest(docId, {
        tripId, role: REFERRER_SIG_ROLE, roleName: ROLE_NAME, tripName, schoolName,
        leaderName: referrerName, previewHTML: getPreviewHTML(), requiresId: false,
      });
      await submitSignature(docId, dataUrl);
      onSaved();
    } catch (e) {
      console.error(e);
      setError("שגיאה בשמירה. נסה/י שוב.");
    } finally {
      setSaving(false);
    }
  }

  if (signature && !replacing) {
    return (
      <div className="space-y-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={signature} alt={`החתימה של ${referrerName}`} className="w-full h-[90px] object-contain border border-border rounded bg-white p-1" />
        <Button variant="outline" onClick={() => setReplacing(true)}>החלף חתימה</Button>
      </div>
    );
  }

  return (
    <div className="space-y-5 min-w-0">
      {previousSigner && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded px-3 py-2">
          החתימה השמורה שייכת ל{previousSigner} ולכן אינה מופיעה בטפסים. נדרשת חתימה של {referrerName}.
        </p>
      )}
      <div className="space-y-2">
        <p className="text-sm font-medium">חתימה כאן</p>
        <SignatureCanvas ref={canvasRef} />
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex items-center gap-2">
          <Button onClick={saveHere} disabled={saving}>{saving ? "שומר..." : "שמור חתימה"}</Button>
          <Button variant="outline" onClick={() => { canvasRef.current?.clear(); setError(""); }} disabled={saving}>נקה</Button>
        </div>
      </div>

      <div className="space-y-2 border-t border-border pt-4">
        <p className="text-sm font-medium">או שליחת קישור לחתימה</p>
        <RemoteSignature
          tripId={tripId}
          role={REFERRER_SIG_ROLE}
          roleName={ROLE_NAME}
          tripName={tripName}
          schoolName={schoolName}
          leaderName={referrerName}
          label=""
          getPreviewHTML={getPreviewHTML}
        />
      </div>
    </div>
  );
}
