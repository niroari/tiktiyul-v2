"use client";

import { useRef, useState } from "react";
import * as XLSX from "xlsx";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Student, Gender } from "@/lib/types";

type ParsedStudent = Omit<Student, "id">;

// ─── Parse Excel rows into student objects ────────────────────────────────────
// Supports Ministry of Education formats and simple name+phone lists.
// Column positions are detected from the header row so extra columns don't
// shift offsets.
//
// Known formats:
//   Ministry (old):   [ת.ז, שם משפחה, שם פרטי, כיתה, מקבילה, טלפון]
//   Ministry (new):   [מספר, ת.ז, שם משפחה, שם פרטי, כיתה, מקבילה, מין, טלפון]
//   Ministry (new+):  [מספר, ת.ז, שם משפחה, שם פרטי, כיתה, מקבילה, שם כיתה, מין]
//   Simple list:      [מספר, שם פרטי, שם משפחה, (עמודות נוספות), טלפון]

function cv(row: unknown[], idx: number | undefined): string {
  if (idx === undefined) return "";
  return String(row[idx] ?? "").trim();
}

function parseRows(rows: unknown[][]): ParsedStudent[] {
  // Find the header row — prefer one containing "ת.ז", then one containing "שם פרטי"
  let colMap: Record<string, number> | null = null;
  let dataStart = 0;
  let simpleFormat = false;

  for (let i = 0; i < Math.min(rows.length, 6); i++) {
    const cells = rows[i].map((c) => String(c ?? "").trim());
    if (cells.includes("ת.ז")) {
      colMap = Object.fromEntries(cells.map((h, idx) => [h, idx]));
      dataStart = i + 1;
      simpleFormat = false;
      break;
    }
    if (!colMap && cells.includes("שם פרטי")) {
      colMap = Object.fromEntries(cells.map((h, idx) => [h, idx]));
      dataStart = i + 1;
      simpleFormat = true;
      // keep scanning in case a later row has "ת.ז"
    }
  }

  const students: ParsedStudent[] = [];

  for (let i = dataStart; i < rows.length; i++) {
    const row = rows[i];
    let last = "", first = "", grade = "", kita = "", genderRaw = "", phone = "", idNumber = "";

    if (colMap && !simpleFormat) {
      // Ministry format: require a valid ת.ז
      const tzVal = cv(row, colMap["ת.ז"]);
      if (!/^\d{7,9}$/.test(tzVal)) continue;
      idNumber  = tzVal;
      last      = cv(row, colMap["שם משפחה"]);
      first     = cv(row, colMap["שם פרטי"]);
      grade     = cv(row, colMap["כיתה"]);
      kita      = cv(row, colMap["מקבילה"]);
      genderRaw = cv(row, colMap["מין"]);
      phone     = cv(row, colMap["טלפון נייד"] ?? colMap["טלפון"]);
    } else if (colMap && simpleFormat) {
      // Simple format: just name + phone, no ID required
      first     = cv(row, colMap["שם פרטי"]);
      last      = cv(row, colMap["שם משפחה"]);
      genderRaw = cv(row, colMap["מין"]);
      phone     = cv(row, colMap["טלפון נייד"] ?? colMap["טלפון"]);
      if (!first && !last) continue;
    } else {
      // Headerless positional fallback
      const col0 = String(row[0] ?? "").trim();
      const col1 = String(row[1] ?? "").trim();
      if (/^\d{7,9}$/.test(col1)) {
        idNumber = col1;
        last = cv(row, 2); first = cv(row, 3); grade = cv(row, 4);
        kita = cv(row, 5); genderRaw = cv(row, 6); phone = cv(row, 7);
      } else if (/^\d{7,9}$/.test(col0)) {
        idNumber = col0;
        last = cv(row, 1); first = cv(row, 2); grade = cv(row, 3);
        kita = cv(row, 4); phone = cv(row, 5);
      } else {
        continue;
      }
    }

    if (!first && !last) continue;

    const className = grade && kita ? `${grade}׳${kita}` : grade || kita;
    const gender: Gender = genderRaw === "נ" ? "female" : genderRaw === "ז" ? "male" : "female";

    const student: ParsedStudent = {
      firstName: first,
      lastName: last,
      class: className,
      gender,
      isGoing: true,
      dietaryFlags: { vegetarian: false, vegan: false, glutenFree: false },
    };
    if (phone) student.phone = phone;
    if (idNumber) student.idNumber = idNumber;

    students.push(student);
  }

  return students;
}

// ─── Component ────────────────────────────────────────────────────────────────

type Props = {
  onImport: (students: ParsedStudent[]) => Promise<void>;
};

export function ExcelImport({ onImport }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<ParsedStudent[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  function handleFile(file: File) {
    setError(null);
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target!.result, { type: "array" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "" }) as unknown[][];
        const parsed = parseRows(rows);
        if (parsed.length === 0) {
          setError("לא נמצאו תלמידים בקובץ. בדוק שהפורמט תואם את ההנחיות מעלה.");
          return;
        }
        setPreview(parsed);
      } catch {
        setError("שגיאה בקריאת הקובץ. ודא שהקובץ תקין.");
      }
    };
    reader.readAsArrayBuffer(file);
  }

  function handleClose() {
    setOpen(false);
    setPreview(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleConfirm() {
    if (!preview) return;
    setImporting(true);
    try {
      await onImport(preview);
      handleClose();
    } finally {
      setImporting(false);
    }
  }

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
      >
        <svg className="w-4 h-4 ml-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
        </svg>
        ייבוא מ-Excel
      </Button>

      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
      />

      {/* Import & Instructions Dialog */}
      <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) handleClose(); else setOpen(true); }}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] flex flex-col" dir="rtl">
          <DialogHeader>
            <DialogTitle>ייבוא תלמידים מקובץ Excel</DialogTitle>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto space-y-4 py-1">
            {/* Excel format instructions */}
            <div className="rounded-[var(--radius)] border border-border bg-muted/40 p-3.5 text-xs text-muted-foreground space-y-3">
              <p className="font-semibold text-foreground text-xs sm:text-sm">פורמט קובץ Excel לייבוא</p>

              {/* Ministry format */}
              <div className="space-y-1.5">
                <p className="font-medium text-foreground">פורמט משרד החינוך (עם ת.ז וכיתה):</p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { name: "ת.ז", required: true },
                    { name: "שם משפחה", required: true },
                    { name: "שם פרטי", required: true },
                    { name: "כיתה", required: true },
                    { name: "מקבילה", required: true },
                    { name: "מין", required: false },
                    { name: "טלפון נייד", required: false },
                  ].map(({ name, required }) => (
                    <span
                      key={name}
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-mono border ${
                        required
                          ? "bg-white border-border text-foreground font-medium"
                          : "bg-white border-dashed border-border text-muted-foreground"
                      }`}
                    >
                      {name}
                      {!required && <span className="mr-1 text-[10px]">(אופציונלי)</span>}
                    </span>
                  ))}
                </div>
              </div>

              {/* Simple list format */}
              <div className="space-y-1.5">
                <p className="font-medium text-foreground">פורמט רשימה פשוטה (ללא ת.ז, למש"צים ועוד):</p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { name: "שם פרטי", required: true },
                    { name: "שם משפחה", required: true },
                    { name: "טלפון", required: false },
                    { name: "מין", required: false },
                  ].map(({ name, required }) => (
                    <span
                      key={name}
                      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-mono border ${
                        required
                          ? "bg-white border-border text-foreground font-medium"
                          : "bg-white border-dashed border-border text-muted-foreground"
                      }`}
                    >
                      {name}
                      {!required && <span className="mr-1 text-[10px]">(אופציונלי)</span>}
                    </span>
                  ))}
                </div>
              </div>

              <p className="text-[11px]">הקובץ צריך לכלול שורת כותרות — סדר העמודות לא משנה.</p>
            </div>

            {/* Error Message */}
            {error && (
              <p className="text-xs text-destructive bg-destructive/10 border border-destructive/20 p-2.5 rounded-[var(--radius-sm)]">
                {error}
              </p>
            )}

            {/* Upload Area (when no preview yet) */}
            {!preview ? (
              <div
                onClick={() => inputRef.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "copy";
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFile(file);
                }}
                className="border-2 border-dashed border-border hover:border-primary/60 hover:bg-muted/20 transition-all rounded-[var(--radius)] p-8 text-center cursor-pointer flex flex-col items-center justify-center gap-2.5"
              >
                <div className="w-12 h-12 rounded-full bg-primary/10 text-primary flex items-center justify-center">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">לחץ/י לבחירת קובץ או גרור/י קובץ לכאן</p>
                  <p className="text-xs text-muted-foreground mt-0.5">קבצי Excel (.xlsx, .xls) או CSV</p>
                </div>
                <Button type="button" variant="outline" size="sm" className="mt-1 pointer-events-none">
                  בחר קובץ מהמחשב
                </Button>
              </div>
            ) : (
              /* Preview table (when file loaded) */
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm text-muted-foreground">
                    נמצאו <span className="font-semibold text-foreground">{preview.length}</span> תלמידים בקובץ.
                    תצוגה מקדימה (10 ראשונים):
                  </p>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setPreview(null);
                      setError(null);
                      if (inputRef.current) inputRef.current.value = "";
                    }}
                    className="text-xs text-primary hover:text-primary/80"
                  >
                    בחר קובץ אחר
                  </Button>
                </div>

                <div className="overflow-auto border border-border rounded-[var(--radius-sm)] max-h-56">
                  <table className="w-full text-sm">
                    <thead className="bg-muted border-b border-border sticky top-0">
                      <tr>
                        <th className="text-right px-3 py-2 font-medium text-muted-foreground">שם משפחה</th>
                        <th className="text-right px-3 py-2 font-medium text-muted-foreground">שם פרטי</th>
                        <th className="text-right px-3 py-2 font-medium text-muted-foreground">כיתה</th>
                        <th className="text-right px-3 py-2 font-medium text-muted-foreground">מגדר</th>
                        <th className="text-right px-3 py-2 font-medium text-muted-foreground">טלפון</th>
                      </tr>
                    </thead>
                    <tbody>
                      {preview.slice(0, 10).map((s, i) => (
                        <tr key={i} className="border-b border-border last:border-0 hover:bg-muted/50">
                          <td className="px-3 py-2 font-medium">{s.lastName}</td>
                          <td className="px-3 py-2">{s.firstName}</td>
                          <td className="px-3 py-2">{s.class}</td>
                          <td className="px-3 py-2">
                            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium
                              ${s.gender === "female" ? "bg-pink-50 text-pink-700" : "bg-blue-50 text-blue-700"}`}>
                              {s.gender === "female" ? "בת" : "בן"}
                            </span>
                          </td>
                          <td className="px-3 py-2 text-muted-foreground">{s.phone || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {preview.length > 10 && (
                  <p className="text-xs text-muted-foreground">
                    ועוד {preview.length - 10} תלמידים נוספים...
                  </p>
                )}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 mt-2">
            <Button variant="outline" onClick={handleClose}>ביטול</Button>
            {preview && (
              <Button onClick={handleConfirm} disabled={importing}>
                {importing ? "מייבא..." : `ייבא ${preview.length} תלמידים`}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
