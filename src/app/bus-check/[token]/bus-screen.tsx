"use client";

import { useRef, useState } from "react";
import { BusChecklist, BusVehicleFields } from "@/components/bus-check/bus-form";
import { SignatureCanvas, type SignatureCanvasHandle } from "@/components/signature-canvas";
import { failedCount, unmarkedCount } from "@/lib/bus-check";
import type { InspectionBus, useInspection } from "./use-inspection";

const PRIMARY = "w-full min-h-12 rounded-lg bg-primary text-primary-foreground font-medium";
const SECONDARY = "w-full min-h-12 rounded-lg border border-border bg-card text-foreground font-medium";

function Notice({ tone = "amber", title, children }: { tone?: "amber" | "green"; title: string; children?: React.ReactNode }) {
  return (
    <div role="status" className={`rounded-xl border p-4 space-y-3 ${tone === "green" ? "bg-green-50 border-green-200 text-green-900" : "bg-amber-50 border-amber-300 text-amber-950"}`}>
      <p className="text-sm font-bold">{title}</p>
      {children}
    </div>
  );
}

export function BusScreen({ bus, inspection, onClose }: {
  bus: InspectionBus;
  inspection: ReturnType<typeof useInspection>;
  onClose: () => void;
}) {
  const canvasRef = useRef<SignatureCanvasHandle>(null);
  const [error, setError] = useState("");
  const editable = bus.mine && !bus.signed && !bus.conflict;
  const unmarked = unmarkedCount(bus);
  const fails = failedCount(bus);
  const other = bus.claimedBy ?? "בודק/ת אחר/ת";

  function sign() {
    const canvas = canvasRef.current;
    if (!canvas || canvas.isEmpty()) { setError("נא לחתום בתיבה לפני הסיום"); return; }
    if (unmarked > 0 && !window.confirm(`${unmarked === 1 ? "נשאר סעיף אחד" : `נשארו ${unmarked} סעיפים`} בלי סימון. לחתום בכל זאת?`)) return;
    setError("");
    inspection.sign(bus.id, canvas.toDataURL());
    window.scrollTo(0, 0);
  }

  return (
    <div className="space-y-4">
      {bus.conflict === "taken" && (
        <Notice title={`${other} התחיל/ה לבדוק את האוטובוס הזה. הסימונים שלך לא נשלחו.`}>
          <button type="button" onClick={() => inspection.start(bus.id, true)} className={PRIMARY}>להמשיך אני, עם הסימונים שלי</button>
          <button type="button" onClick={() => inspection.discard(bus.id)} className={SECONDARY}>לוותר על הסימונים שלי</button>
        </Notice>
      )}
      {(bus.conflict === "signed" || bus.conflict === "removed") && (
        <Notice title={bus.conflict === "signed" ? "האוטובוס כבר נחתם, ולכן הסימונים האחרונים שלך לא נשמרו." : "האוטובוס הוסר מהרשימה."}>
          <button type="button" onClick={() => inspection.discard(bus.id)} className={SECONDARY}>הבנתי</button>
        </Notice>
      )}
      {!bus.conflict && bus.signed && (
        <Notice tone="green" title={bus.mine
          ? bus.unsent ? "חתמת. הבדיקה שמורה בטלפון ותישלח כשהחיבור יחזור." : "✓ הבדיקה נחתמה ונשלחה. תודה!"
          : `✓ האוטובוס נבדק ונחתם${bus.inspectorName ? ` ע"י ${bus.inspectorName}` : ""}.`}>
          {bus.mine && (
            <>
              <button type="button" onClick={onClose} className={PRIMARY}>לאוטובוס הבא</button>
              <button
                type="button"
                onClick={() => { if (window.confirm("פתיחה לתיקון תמחק את החתימה, ויהיה צריך לחתום שוב. להמשיך?")) inspection.reopen(bus.id); }}
                className={SECONDARY}
              >
                תיקון הבדיקה
              </button>
            </>
          )}
        </Notice>
      )}
      {!bus.conflict && !bus.signed && !bus.mine && (bus.claimedBy ? (
        <Notice title={`האוטובוס בבדיקה אצל ${other}.`}>
          <button
            type="button"
            onClick={() => { if (window.confirm(`לקחת את הבדיקה מ${other}? מה שכבר סומן יישאר.`)) inspection.start(bus.id, true); }}
            className={SECONDARY}
          >
            לקחת את הבדיקה
          </button>
        </Notice>
      ) : (
        <button type="button" onClick={() => inspection.start(bus.id)} className={PRIMARY}>להתחיל את הבדיקה</button>
      ))}

      <section className="bg-card border border-border rounded-xl p-4">
        <BusChecklist large disabled={!editable} bus={bus} onChange={(patch) => inspection.change(bus.id, patch)} />
      </section>
      <section className="bg-card border border-border rounded-xl p-4">
        <BusVehicleFields large disabled={!editable} bus={bus} onChange={(patch) => inspection.change(bus.id, patch)} />
      </section>

      {editable && (
        <section className="bg-card border border-border rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold">חתימת הבודק/ת: {bus.inspectorName}</h3>
          {unmarked > 0 && <p className="text-sm text-amber-800">{unmarked === 1 ? "נשאר סעיף אחד בלי סימון." : `נשארו ${unmarked} סעיפים בלי סימון.`}</p>}
          {fails > 0 && <p className="text-sm text-red-800">{fails === 1 ? "סעיף אחד סומן כלא תקין." : `${fails} סעיפים סומנו כלא תקינים.`} כדאי לעדכן גם את אחראי/ת הטיול.</p>}
          <SignatureCanvas ref={canvasRef} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="flex gap-2">
            <button type="button" onClick={() => { canvasRef.current?.clear(); setError(""); }} className="min-h-12 px-5 rounded-lg border border-border">ניקוי</button>
            <button type="button" onClick={sign} className={PRIMARY}>סיום וחתימה</button>
          </div>
        </section>
      )}
    </div>
  );
}
