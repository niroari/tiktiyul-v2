"use client";

import { CHECK_ITEMS, type BusEntry, type CheckVal, type InspectorPatch } from "@/lib/bus-check";

// Inspection form fields shared by the appendix page and the inspector link.
// `large` is the phone layout: bigger targets, and 16px text so iOS doesn't zoom in on focus.

type FormBus = Pick<BusEntry,
  "driverName" | "driverPhone" | "companyName" | "companyPhone" | "licenseNum" | "busAge" | "checks">;

type Props = { bus: FormBus; onChange: (patch: InspectorPatch) => void; large?: boolean; disabled?: boolean };

const HEADING = "text-xs font-semibold text-foreground border-b border-border pb-1";

export function Field({ label, value, onChange, type = "text", ltr, large, disabled, placeholder }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: "text" | "tel" | "date";
  ltr?: boolean;
  large?: boolean;
  disabled?: boolean;
  placeholder?: string;
}) {
  return (
    <label className="block space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <input
        type={type}
        dir={ltr ? "ltr" : undefined}
        value={value}
        maxLength={100}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={`w-full border border-border rounded-[var(--radius-sm)] px-3 py-2 bg-white focus:outline-none focus:border-primary disabled:bg-muted/50 disabled:text-foreground ${large ? "text-base min-h-11" : "text-sm"}`}
      />
    </label>
  );
}

function CheckToggle({ label, val, onChange, large, disabled }: {
  label: string;
  val: CheckVal;
  onChange: (v: CheckVal) => void;
  large?: boolean;
  disabled?: boolean;
}) {
  const size = large ? "min-h-11 px-4 text-sm font-medium flex-1 sm:flex-none" : "px-2.5 py-1 text-xs";
  const option = (value: "ok" | "fail", text: string, on: string, off: string) => (
    <button
      type="button"
      aria-pressed={val === value}
      disabled={disabled}
      onClick={() => onChange(val === value ? "" : value)}
      className={`${size} rounded-[var(--radius-sm)] border transition-colors ${val === value ? on : `border-border text-muted-foreground ${disabled ? "opacity-50" : off}`}`}
    >
      {text}
    </button>
  );
  return (
    <div role="group" aria-label={label} className="flex gap-2 justify-center flex-shrink-0">
      {option("ok", "תקין", "bg-[var(--success)] text-white border-transparent", "hover:border-[var(--success)] hover:text-[var(--success)]")}
      {option("fail", "לא תקין", "bg-destructive text-white border-transparent", "hover:border-destructive hover:text-destructive")}
    </div>
  );
}

const AGE_LABEL = "שנתון האוטובוס (לא מעל 10 שנים)";

export function BusVehicleFields({ bus, onChange, large, disabled }: Props) {
  const shared = { large, disabled };
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
      <div className="space-y-3">
        <h3 className={HEADING}>פרטי הנהג</h3>
        <Field {...shared} label="שם" value={bus.driverName} onChange={(driverName) => onChange({ driverName })} />
        <Field {...shared} label="מספר טלפון נייד" type="tel" ltr value={bus.driverPhone} onChange={(driverPhone) => onChange({ driverPhone })} />
      </div>
      <div className="space-y-3">
        <h3 className={HEADING}>פרטי חברת ההסעה</h3>
        <Field {...shared} label="שם החברה" value={bus.companyName} onChange={(companyName) => onChange({ companyName })} />
        <Field {...shared} label="מספר טלפון במשרד החברה" type="tel" ltr value={bus.companyPhone} onChange={(companyPhone) => onChange({ companyPhone })} />
        <Field {...shared} label="מספר רישוי הרכב" ltr value={bus.licenseNum} onChange={(licenseNum) => onChange({ licenseNum })} />
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">{AGE_LABEL}</p>
          <CheckToggle {...shared} label={AGE_LABEL} val={bus.busAge} onChange={(busAge) => onChange({ busAge })} />
        </div>
      </div>
    </div>
  );
}

export function BusChecklist({ bus, onChange, large, disabled }: Props) {
  return (
    <div>
      <h3 className={`${HEADING} mb-3`}>רשימת תיוג</h3>
      <ul className="space-y-2">
        {CHECK_ITEMS.map((item, i) => (
          <li key={i} className={`border-b border-border/50 last:border-0 ${large ? "py-3 space-y-2 sm:flex sm:items-center sm:gap-4 sm:space-y-0" : "flex items-center justify-between gap-4 py-2"}`}>
            <p className="text-sm flex-1">{item}</p>
            <CheckToggle large={large} disabled={disabled} label={item} val={bus.checks[i]} onChange={(v) => onChange({ checks: { [i]: v } })} />
          </li>
        ))}
      </ul>
    </div>
  );
}
