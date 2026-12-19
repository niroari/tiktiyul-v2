"use client";

import { useRef } from "react";
import { useParams } from "next/navigation";
import { getAppendix } from "@/lib/firestore/appendix";
import { extractVavBuses, formatVavClassSelections, getVavDriver } from "@/lib/vav";
import { CHECK_ITEMS, emptyBus, failedCount, type BusEntry, type BusPatch, type CheckVal } from "@/lib/bus-check";
import { useTrip } from "@/hooks/use-trip";
import { useAuth } from "@/components/auth-provider";
import { BusChecklist, BusVehicleFields, Field } from "@/components/bus-check/bus-form";
import { SignatureCanvas, SignatureCanvasHandle } from "@/components/signature-canvas";
import { printHTML, esc, safeSigUrl } from "@/components/appendix-actions";
import { ShareBusCheck } from "./share-dialog";
import { useBusCheck } from "./use-bus-check";

// ─── HTML builder ─────────────────────────────────────────────────────────────

function buildBusHTML(bus: BusEntry): string {
  const checkRow = (label: string, val: CheckVal) => `
    <tr>
      <td style="padding:6px 8px">${esc(label)}</td>
      <td style="width:70px;text-align:center;padding:6px 8px">
        ${val === "ok" ? "✓ תקין" : val === "fail" ? "✗ לא תקין" : ""}
      </td>
    </tr>`;

  return `
    <div class="header">
      <div class="title">נספח ט"ו — בדיקת אוטובוס לפני היציאה לטיול</div>
    </div>
    <div class="meta" style="margin-bottom:16px">
      <span>אזור הטיול: <strong>${esc(bus.area)}</strong></span>
      <span>שכבת הגיל/כיתה: <strong>${esc(bus.gradeClass)}</strong></span>
      <span>תאריך: <strong>${esc(bus.date)}</strong></span>
      ${bus.busNum ? `<span>אוטובוס מס׳: <strong>${esc(bus.busNum)}</strong></span>` : ""}
    </div>

    <div class="section-title">פרטי הנהג</div>
    <table style="margin-bottom:12px">
      <tr><th style="width:160px">שם</th><td>${esc(bus.driverName)}</td></tr>
      <tr><th>מספר טלפון נייד</th><td style="direction:ltr;text-align:right">${esc(bus.driverPhone)}</td></tr>
    </table>

    <div class="section-title">פרטי חברת ההסעה</div>
    <table style="margin-bottom:12px">
      <tr><th style="width:160px">שם החברה</th><td>${esc(bus.companyName)}</td></tr>
      <tr><th>מספר טלפון במשרד החברה</th><td style="direction:ltr;text-align:right">${esc(bus.companyPhone)}</td></tr>
      <tr><th>מספר הרישוי של הרכב</th><td>${esc(bus.licenseNum)}</td></tr>
      <tr><th>שנתון האוטובוס (לא מעל 10 שנים)</th>
        <td>${bus.busAge === "ok" ? "✓ תקין" : bus.busAge === "fail" ? "✗ לא תקין" : ""}</td></tr>
    </table>

    <div class="section-title">רשימת תיוג</div>
    <table style="margin-bottom:16px">
      <thead><tr>
        <th>נא לוודא את המצאות הפרטים הבאים</th>
        <th style="width:80px;text-align:center">תקין</th>
      </tr></thead>
      <tbody>
        ${CHECK_ITEMS.map((item, i) => checkRow(item, bus.checks[i] ?? "")).join("")}
      </tbody>
    </table>

    <table style="width:100%;border:none;border-collapse:collapse;margin-top:20px">
      <tr>
        <td style="border:none;width:25%;text-align:center;font-size:12px;vertical-align:bottom">
          <div style="padding-bottom:4px;min-height:20px">${esc(bus.inspectorName)}</div>
          <div style="border-top:1px solid #555;padding-top:3px">שם הבודק</div>
        </td>
        <td style="border:none;width:25%;text-align:center;font-size:12px;vertical-align:bottom">
          <div style="padding-bottom:4px;min-height:20px">${esc(bus.inspectorRole)}</div>
          <div style="border-top:1px solid #555;padding-top:3px">תפקיד</div>
        </td>
        <td style="border:none;width:25%;text-align:center;font-size:12px;vertical-align:bottom">
          <div style="padding-bottom:4px;min-height:20px;direction:ltr">${esc(bus.inspectorPhone)}</div>
          <div style="border-top:1px solid #555;padding-top:3px">מספר טלפון</div>
        </td>
        <td style="border:none;width:25%;text-align:center;font-size:12px;vertical-align:bottom">
          <div style="min-height:50px;padding-bottom:4px;display:flex;align-items:flex-end;justify-content:center">
            ${safeSigUrl(bus.signature)
              ? `<img src="${safeSigUrl(bus.signature)}" style="max-height:50px;max-width:120px;object-fit:contain;display:block">`
              : ``}
          </div>
          <div style="border-top:1px solid #555;padding-top:3px">חתימה</div>
        </td>
      </tr>
    </table>`;
}

// ─── Bus state ────────────────────────────────────────────────────────────────

function BusState({ bus }: { bus: BusEntry }) {
  const fails = failedCount(bus);
  const by = bus.inspectorName || bus.claim?.name;
  return (
    <>
      {bus.signature
        ? <span className="text-xs rounded-full bg-white text-[#1b4332] px-2.5 py-0.5">✓ נחתם{by && ` ע"י ${by}`}</span>
        : bus.claim && <span className="text-xs rounded-full border border-white/50 px-2.5 py-0.5">בבדיקה אצל {bus.claim.name}</span>}
      {fails > 0 && (
        <span className="text-xs font-medium rounded-full bg-red-100 text-red-800 px-2.5 py-0.5">
          {fails === 1 ? "ליקוי בסעיף אחד" : `ליקוי ב-${fails} סעיפים`}
        </span>
      )}
    </>
  );
}

// ─── Component ────────────────────────────────────────────────────────────────

export function AppendixBusCheckClient() {
  const { tripId } = useParams<{ tripId: string }>();
  const { trip } = useTrip(tripId);

  const { user } = useAuth();
  const { buses, status, updateBus, addBuses, removeBus } = useBusCheck(tripId);

  // One sig canvas ref per bus (keyed by bus id)
  const sigRefs = useRef<Record<string, SignatureCanvasHandle | null>>({});

  // ── Edit ───────────────────────────────────────────────────────────────────

  /** Inspection work. The first mark on a free bus shows other inspectors that it's taken. */
  function inspect(bus: BusEntry, patch: BusPatch) {
    const claim = user && !bus.claim && !bus.signature
      ? { claim: { by: user.uid, name: bus.inspectorName || user.displayName || "אחראי/ת הטיול", at: Date.now() } }
      : {};
    updateBus(bus.id, { ...patch, ...claim });
  }

  function saveSignature(bus: BusEntry) {
    const handle = sigRefs.current[bus.id];
    if (!handle || handle.isEmpty()) return;
    inspect(bus, { signature: handle.toDataURL() });
  }

  function clearSignature(id: string) {
    sigRefs.current[id]?.clear();
    updateBus(id, { signature: "" });
  }

  // ── Import from vav ────────────────────────────────────────────────────────

  async function importFromVav() {
    try {
      const raw = await getAppendix(tripId, "vav");
      const vavBuses = extractVavBuses(raw);
      if (vavBuses.length === 0) {
        alert("לא נמצאו אוטובוסים בטבלת השליטה (נספח ו׳). יש להגדיר אוטובוסים בטבלת השליטה תחילה.");
        return;
      }
      if (buses.length > 0 && !confirm("פעולה זו תוסיף את האוטובוסים מטבלת השליטה לרשימה הקיימת. להמשיך?")) {
        return;
      }
      const { num, order } = nextBus();
      addBuses(vavBuses.map((b, i) => {
        const driver = getVavDriver(b);
        const gradeClass = formatVavClassSelections(b.classSelections);
        const newBus = emptyBus(crypto.randomUUID(), order + i, String(num + i));
        newBus.gradeClass = gradeClass;
        if (driver?.name) newBus.driverName = driver.name;
        if (driver?.phone) newBus.driverPhone = driver.phone;
        if (trip?.startDate) newBus.date = trip.startDate;
        if (trip?.name) newBus.area = trip.name;
        if (trip?.transport) newBus.companyName = trip.transport;
        return newBus;
      }));
    } catch (err) {
      console.error("Error importing buses from vav:", err);
      alert("אירעה שגיאה בייבוא הנתונים מטבלת השליטה.");
    }
  }

  function nextBus() {
    return { num: buses.length + 1, order: Math.max(-1, ...buses.map((b) => b.order)) + 1 };
  }

  function addBus() {
    const { num, order } = nextBus();
    addBuses([emptyBus(crypto.randomUUID(), order, String(num))]);
  }

  // ── Print ──────────────────────────────────────────────────────────────────

  function printAll() {
    const body = buses.map((b) =>
      `<div style="page-break-after:always">${buildBusHTML(b)}</div>`
    ).join("");
    printHTML(body, 'נספח ט"ו — בדיקת אוטובוס לפני היציאה לטיול');
  }

  function printOne(bus: BusEntry) {
    printHTML(buildBusHTML(bus), `נספח ט"ו — אוטובוס ${bus.busNum || buses.indexOf(bus) + 1}`);
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-foreground">{'נספח ט"ו — בדיקת אוטובוס לפני היציאה לטיול'}</h1>
          <p className="text-sm text-muted-foreground mt-0.5">{trip?.name ?? ""}</p>
        </div>
        <div className="flex items-center gap-3">
          <span className={`text-xs flex-shrink-0 ${status === "saved" ? "text-[var(--success)]" : status === "error" ? "text-destructive" : "text-muted-foreground"}`}>
            {status === "saving" ? "שומר..." : status === "saved" ? "נשמר ✓" : status === "error" ? "השמירה נכשלה. בדוק/י את החיבור ונסה/י שוב." : ""}
          </span>
          {buses.length > 1 && (
            <button onClick={printAll}
              className="flex items-center gap-1.5 px-3 py-1.5 text-sm border border-border rounded-[var(--radius-sm)] hover:bg-muted/50 transition-colors">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
              </svg>
              הדפס הכל
            </button>
          )}
          <ShareBusCheck tripId={tripId} tripName={trip?.name ?? ""} hasBuses={buses.length > 0} />
        </div>
      </div>

      {/* Empty state */}
      {buses.length === 0 && (
        <div className="bg-white rounded-[var(--radius)] border border-border shadow-[var(--shadow-card)] p-10 text-center space-y-4">
          <p className="text-sm text-muted-foreground">טרם הוגדרו אוטובוסים</p>
          <div className="flex justify-center gap-3">
            <button onClick={importFromVav}
              className="flex items-center gap-1.5 px-4 py-2 text-sm border border-border rounded-[var(--radius-sm)] hover:bg-muted/50 transition-colors">
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
              </svg>
              יבא מטבלת שליטה
            </button>
            <button onClick={addBus}
              className="px-4 py-2 text-sm bg-primary text-primary-foreground rounded-[var(--radius-sm)] hover:bg-primary/90 transition-colors">
              + הוסף אוטובוס
            </button>
          </div>
        </div>
      )}

      {/* Bus forms */}
      {buses.map((bus, idx) => (
        <div key={bus.id} className="bg-white rounded-[var(--radius)] border border-border shadow-[var(--shadow-card)] overflow-hidden">
          {/* Bus header bar */}
          <div className="flex items-center justify-between gap-3 px-5 py-3 bg-[#1b4332] text-white">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span className="font-semibold text-sm">אוטובוס {bus.busNum || idx + 1}</span>
              <BusState bus={bus} />
            </div>
            <div className="flex gap-2 flex-shrink-0">
              <button onClick={() => printOne(bus)}
                className="text-xs px-3 py-1 border border-white/40 rounded hover:bg-white/10 transition-colors flex items-center gap-1">
                <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                </svg>
                הדפס
              </button>
              <button onClick={() => removeBus(bus.id)}
                className="text-xs px-2 py-1 border border-white/40 rounded hover:bg-white/10 transition-colors">✕</button>
            </div>
          </div>

          <div className="p-5 space-y-5">
            {/* Header fields */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <Field label="מספר אוטובוס" value={bus.busNum} placeholder="1" onChange={(busNum) => updateBus(bus.id, { busNum })} />
              <Field label="אזור הטיול" value={bus.area} onChange={(area) => updateBus(bus.id, { area })} />
              <Field label="שכבת גיל / כיתה" value={bus.gradeClass} onChange={(gradeClass) => updateBus(bus.id, { gradeClass })} />
              <Field label="תאריך" type="date" value={bus.date} onChange={(date) => updateBus(bus.id, { date })} />
            </div>

            <BusVehicleFields bus={bus} onChange={(patch) => patch.busAge === undefined ? updateBus(bus.id, patch) : inspect(bus, patch)} />
            <BusChecklist bus={bus} onChange={(patch) => inspect(bus, patch)} />

            {/* Inspector + Signature */}
            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-foreground border-b border-border pb-1">פרטי הבודק וחתימה</h3>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Field label="שם הבודק" value={bus.inspectorName} onChange={(inspectorName) => updateBus(bus.id, { inspectorName })} />
                <Field label="תפקיד" value={bus.inspectorRole} onChange={(inspectorRole) => updateBus(bus.id, { inspectorRole })} />
                <Field label="מספר טלפון" type="tel" ltr value={bus.inspectorPhone} onChange={(inspectorPhone) => updateBus(bus.id, { inspectorPhone })} />
              </div>
              <div className="space-y-2">
                <p className="text-xs font-medium text-muted-foreground">חתימה</p>
                {bus.signature ? (
                  <div className="flex items-center gap-4">
                    <img src={bus.signature} alt="חתימה"
                      className="h-16 border border-border rounded-[var(--radius-sm)] p-1 bg-white" />
                    <button onClick={() => clearSignature(bus.id)}
                      className="text-sm text-destructive hover:text-destructive/80 transition-colors">
                      מחק חתימה
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <SignatureCanvas
                      ref={(el) => { sigRefs.current[bus.id] = el; }}
                    />
                    <button onClick={() => saveSignature(bus)}
                      className="px-3 py-1.5 text-sm border border-border rounded-[var(--radius-sm)] hover:bg-muted/50 transition-colors">
                      שמור חתימה
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      ))}

      {/* Add bus button (when buses exist) */}
      {buses.length > 0 && (
        <div className="flex gap-3">
          <button onClick={addBus}
            className="px-4 py-2 text-sm border border-border rounded-[var(--radius-sm)] hover:bg-muted/50 transition-colors">
            + הוסף אוטובוס
          </button>
          <button onClick={importFromVav}
            className="px-4 py-2 text-sm border border-border rounded-[var(--radius-sm)] hover:bg-muted/50 transition-colors">
            יבא מטבלת שליטה
          </button>
        </div>
      )}
    </div>
  );
}
