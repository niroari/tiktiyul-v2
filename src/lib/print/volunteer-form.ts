import type { Trip } from "@/lib/types";
import { esc, safeSig } from "@/lib/print/build-trip-html";

// ─── Volunteer insurance form (נספח ט׳) ───────────────────────────────────────
// Rendered both on the signing page and in the print window. The signing page
// styles every td/th (borders, small font, green headers), so each cell here
// sets its own border, padding, font size and background inline.

export type ReferrerConfig = { date: string; referrerName: string; referrerRole: string };

type VolunteerFormData = {
  formId:              string;   // seeds the stamp's tilt, so a form always looks the same
  name:                string;
  phone?:              string;
  idNumber?:           string;
  address?:            string;
  signature?:          string | null;
  trip:                Trip | null;
  referrer:            ReferrerConfig;
  referrerSignature?:  string | null;
};

const STAMP_URL = "/school-stamp.png";

/** The stamp image carries this school's name and address, so other schools must not get it. */
function hasSchoolStamp(trip: Trip | null): boolean {
  return (trip?.schoolName ?? "").replace(/[-־\s]+/g, " ").includes("בן גוריון");
}

function formatDateHe(iso: string | undefined): string {
  if (!iso) return "";
  return new Date(iso).toLocaleDateString("he-IL", { day: "numeric", month: "numeric", year: "numeric" });
}

function daysBetween(start: string, end: string): number {
  return Math.max(1, Math.round((new Date(end).getTime() - new Date(start).getTime()) / 86400000) + 1);
}

const ltr = (text: string) => `<span dir="ltr" style="display:inline-block;">${esc(text)}</span>`;

// ─── Layout building blocks ───────────────────────────────────────────────────

const CELL  = "border:none;background:none;color:#000;font-size:14px;line-height:1.5;text-align:right;vertical-align:bottom;";
const TABLE = "width:100%;border-collapse:collapse;margin:0 0 14px;";

const labelCell = (text: string) => `<td style="${CELL}width:1%;white-space:nowrap;padding:3px 0 3px 8px;">${text}</td>`;
const valueCell = (html: string, width = "auto") =>
  `<td style="${CELL}width:${width};padding:3px 6px;border-bottom:1px solid #000;font-weight:bold;">${html || "&nbsp;"}</td>`;
const gapCell = `<td style="${CELL}width:20px;min-width:20px;padding:0;"></td>`;
const row = (...cells: string[]) => `<table style="${TABLE}"><tr>${cells.join("")}</tr></table>`;

const GRID = "border:1px solid #000;color:#000;font-size:13px;line-height:1.5;text-align:right;padding:8px;";
const gridHead = (text: string, width: string) =>
  `<th style="${GRID}width:${width};background:#f0f0f0;font-weight:bold;vertical-align:middle;">${text}</th>`;
const gridCell = (html: string) =>
  `<td style="${GRID}background:none;vertical-align:middle;">${html || "&nbsp;"}</td>`;

function idBoxes(idNumber: string | undefined): string {
  const digits = (idNumber ?? "").padStart(9, " ").slice(0, 9).split("");
  return `<span dir="ltr" style="display:inline-block;white-space:nowrap;">${digits.map((d, i) =>
    `<span style="display:inline-block;vertical-align:bottom;width:24px;height:24px;border:1px solid #000;${i ? "margin-left:3px;" : ""}text-align:center;line-height:22px;font-size:14px;font-weight:bold;">${esc(d.trim()) || "&nbsp;"}</span>`
  ).join("")}</span>`;
}

function signatureField(label: string, html: string): string {
  return `<table style="width:100%;border-collapse:collapse;margin:0;">
    <tr><td style="${CELL}height:72px;padding:0 4px 4px;text-align:center;border-bottom:1px solid #000;font-weight:bold;">${html || "&nbsp;"}</td></tr>
    <tr><td style="${CELL}padding:4px 0 0;text-align:center;font-size:12px;">${label}</td></tr>
  </table>`;
}

/** A hand never lands the stamp perfectly straight: tilt 2.5°–6° either way, a few px off centre. */
function stampTransform(seed: string): string {
  let h = 0;
  for (const c of seed) h = (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0;
  const tilt = (2.5 + (h % 36) / 10) * ((h >>> 8) % 2 ? 1 : -1);
  const dx = ((h >>> 12) % 13) - 6;
  const dy = ((h >>> 16) % 7) - 3;
  return `translate(${dx}px,${dy}px) rotate(${tilt.toFixed(1)}deg)`;
}

function stampAndSignature(formId: string, withStamp: boolean, signature: string | null): string {
  const stamp = withStamp
    ? `<img src="${STAMP_URL}" alt="" style="position:absolute;left:10px;top:17px;width:200px;height:54px;opacity:0.8;transform:${stampTransform(formId)};" />`
    : "";
  const sig = signature
    ? `<img src="${esc(signature)}" alt="" style="position:absolute;left:-8px;top:4px;width:236px;height:80px;object-fit:contain;" />`
    : "";
  return `<div dir="ltr" style="position:relative;width:220px;height:88px;margin:0 auto;">${stamp}${sig}</div>`;
}

// ─── Form ─────────────────────────────────────────────────────────────────────

export function getVolunteerFormHTML({ formId, name, phone, idNumber, address, signature, trip, referrer, referrerSignature }: VolunteerFormData): string {
  const days = trip?.startDate && trip?.endDate ? String(daysBetween(trip.startDate, trip.endDate)) : "";
  const purpose = [trip?.name, trip?.schoolName].filter(Boolean).join(" — ");
  const volunteerSig = safeSig(signature);

  return `
<div dir="rtl" style="font-family:'David','Arial',sans-serif;max-width:700px;margin:0 auto;padding:24px 16px;font-size:14px;line-height:1.5;color:#000;text-align:right;">
  <div style="text-align:center;margin-bottom:24px;">
    <p style="font-weight:bold;margin:0 0 6px;">נספח ט'</p>
    <p style="font-weight:bold;font-size:17px;text-decoration:underline;margin:0;">טופס ביטוח למתנדב</p>
  </div>

  ${row(labelCell("הרינו לאשר בזה כי המתנדב/ת"), valueCell(esc(name)))}
  ${row(labelCell("מס' ת.ז"), `<td style="${CELL}padding:3px 0;">${idBoxes(idNumber)}</td>`)}
  ${row(labelCell("כתובת"), valueCell(esc(address), "55%"), gapCell, labelCell("מס' טלפון"), valueCell(phone ? ltr(phone) : ""))}
  ${row(labelCell("התנדב לעבוד בתפקיד"), valueCell("הורה מלווה"))}
  ${row(labelCell("למען"), valueCell(esc(purpose)))}
  <p style="font-size:12px;color:#444;margin:-8px 0 16px;">(יש לציין את זהות הגוף או האדם שהפעולה נעשית למענו וכן את מקום הפעולה)</p>
  ${row(
    labelCell("מתאריך"), valueCell(ltr(formatDateHe(trip?.startDate)), "28%"), gapCell,
    labelCell("עד תאריך"), valueCell(ltr(formatDateHe(trip?.endDate)), "28%"), gapCell,
    labelCell("לתקופה של"), valueCell(days), `<td style="${CELL}width:1%;white-space:nowrap;padding:3px 8px 3px 0;">ימים</td>`,
  )}

  <table style="width:100%;border-collapse:collapse;table-layout:fixed;margin:24px 0 28px;">
    <tr>${gridHead("תאריך", "16%")}${gridHead("שם נותן ההפניה", "25%")}${gridHead("תפקידו", "21%")}${gridHead(`חותמת ביה"ס וחתימה`, "38%")}</tr>
    <tr>
      ${gridCell(ltr(formatDateHe(referrer.date)))}
      ${gridCell(`<strong>${esc(referrer.referrerName)}</strong>`)}
      ${gridCell(esc(referrer.referrerRole))}
      <td style="${GRID}background:none;vertical-align:middle;padding:4px 0;">${stampAndSignature(formId, hasSchoolStamp(trip), safeSig(referrerSignature))}</td>
    </tr>
  </table>

  <p style="font-weight:bold;margin:0 0 8px;">אישור המתנדב לקבלת התפקיד</p>
  <table style="width:100%;border-collapse:collapse;table-layout:fixed;margin:0 0 24px;">
    <tr>
      <td style="${CELL}width:45%;padding:0;">${signatureField("שם", esc(name))}</td>
      <td style="${CELL}width:10%;padding:0;"></td>
      <td style="${CELL}width:45%;padding:0;">${signatureField("חתימה", volunteerSig ? `<img src="${esc(volunteerSig)}" alt="" style="height:64px;max-width:100%;object-fit:contain;display:block;margin:0 auto;" />` : "")}</td>
    </tr>
  </table>

  <p style="font-size:12px;color:#444;margin:0;">העתק : תיק טיולים של ביה"ס.</p>
</div>`;
}
