"use client";

import { useState } from "react";
import { Menu } from "@base-ui/react/menu";
import { FileSpreadsheet, FileText, Image as ImageIcon, LoaderCircle, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Escape user-supplied text before inserting into HTML strings. */
export function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Validate a signature data URL before embedding it in HTML. */
export function safeSigUrl(url: string | null): string | null {
  if (!url) return null;
  if (!url.startsWith("data:image/png;base64,") && !url.startsWith("data:image/jpeg;base64,")) return null;
  if (url.length > 300_000) return null;
  return url;
}

export type PrintOptions = {
  fitPages?: boolean;
  paginate?: boolean;
};

function buildDoc(innerHTML: string, title: string, options?: PrintOptions) {
  const fitPages = options?.fitPages ?? false;
  const paginate = options?.paginate ?? false;
  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
  <meta charset="UTF-8"/>
  <title>${title}</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Frank+Ruhl+Libre:wght@400;700&display=swap');
    @page {
      size: A4 portrait;
      margin: ${fitPages ? "8mm" : paginate ? "10mm" : "20mm 15mm 20mm 15mm"};
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Frank Ruhl Libre', 'Arial Hebrew', 'Arial', sans-serif; direction: rtl; text-align: right;
           padding: ${fitPages || paginate ? "0" : "20mm 15mm"}; font-size: 13px; line-height: 1.5; color: #111; background: #fff;
           word-spacing: normal; letter-spacing: normal; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
    th, td { border: 1px solid #999; padding: 6px 8px; text-align: right; font-size: 13px;
             word-spacing: normal; letter-spacing: normal; }
    th { background: #1b4332; color: white; font-weight: 600; }
    .cat-row td { background: #d4edda; font-weight: bold; font-size: 13.5px; }
    .header { text-align: center; border-bottom: 2px solid #1b4332; padding-bottom: 8px; margin-bottom: 12px; }
    .header .ministry { font-size: 11px; color: #555; }
    .header .title { font-size: 18px; font-weight: bold; margin-top: 4px; }
    .footer { font-size: 10px; color: #888; margin-top: 10px; border-top: 1px solid #ccc; padding-top: 6px; }
    .meta { display: flex; gap: 16px; font-size: 12px; margin-bottom: 10px; flex-wrap: nowrap; }
    .meta span { white-space: nowrap; }
    .section-title { font-weight: bold; font-size: 14px; margin: 14px 0 6px; border-bottom: 1px solid #ddd; padding-bottom: 3px; }
    .letter-body { border: 1px solid #ddd; border-radius: 6px; padding: 18px 22px; line-height: 2; font-size: 14px; margin: 10px 0; }
    .print-page {
      width: 794px;
      padding: ${paginate ? "56px 56px" : "30px 30px"};
      background: #fff;
      page-break-after: always;
      break-after: page;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .print-page:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    .print-page-inner {
      width: 100%;
      transform-origin: top right;
    }
    @media print {
      html, body {
        padding: 0 !important;
        margin: 0 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
      }
      .print-page {
        width: 100% !important;
        padding: ${paginate ? "10mm 10mm" : "0"} !important;
        overflow: visible !important;
      }
    }
  </style>
</head>
<body>${innerHTML}</body>
</html>`;
}

/**
 * Paginates `[data-print-block]` elements (or direct body children) into `.print-page`
 * containers so that no block is ever sliced across A4 page boundaries and every page
 * maintains consistent top/bottom/side margins.
 * Elements with `data-keep-with-next="true"` are kept together with the following block.
 * Elements with `data-page-break-before="true"` always start a new page.
 */
function paginateToA4Pages(iDoc: Document) {
  const rawBlocks = Array.from(iDoc.querySelectorAll<HTMLElement>("[data-print-block]"));
  const blocks = rawBlocks.length > 0 ? rawBlocks : Array.from(iDoc.body.children) as HTMLElement[];
  if (blocks.length === 0) return;

  // Group blocks where `data-keep-with-next="true"` chains into the next block
  const groups: HTMLElement[][] = [];
  let currentGroup: HTMLElement[] = [];
  for (const block of blocks) {
    if (block.getAttribute("data-page-break-before") === "true" && currentGroup.length > 0) {
      groups.push(currentGroup);
      currentGroup = [];
    }
    currentGroup.push(block);
    if (block.getAttribute("data-keep-with-next") !== "true") {
      groups.push(currentGroup);
      currentGroup = [];
    }
  }
  if (currentGroup.length > 0) {
    groups.push(currentGroup);
  }

  // Clear body and distribute groups across `.print-page` containers
  iDoc.body.innerHTML = "";
  const maxContentH = 880; // Safe A4 inner content height in px (leaving >= 40mm vertical margins)

  function createPage() {
    const page = iDoc.createElement("div");
    page.className = "print-page";
    const inner = iDoc.createElement("div");
    inner.className = "print-page-inner";
    page.appendChild(inner);
    iDoc.body.appendChild(page);
    return { page, inner };
  }

  let current = createPage();
  let hasItemsOnPage = false;

  for (const group of groups) {
    if (hasItemsOnPage && group[0].getAttribute("data-page-break-before") === "true") {
      current = createPage();
      hasItemsOnPage = false;
    }
    for (const el of group) {
      current.inner.appendChild(el);
    }

    if (hasItemsOnPage && current.inner.scrollHeight > maxContentH) {
      // Move this group to a fresh page so it won't be cut across pages
      current = createPage();
      for (const el of group) {
        current.inner.appendChild(el);
      }
    }
    hasItemsOnPage = true;
  }
}

/**
 * Dynamically scales each `.print-page` so its content always fits within a single A4 page
 * (734px printable width × 1000px conservative printable height inside 8mm margins at 96 DPI).
 */
function fitPagesToA4(iDoc: Document) {
  const pages = Array.from(iDoc.querySelectorAll<HTMLElement>(".print-page"));
  const availW = 734; // 794px - 2 * 30px (8mm)
  const availH = 1000; // Conservative A4 inner height leaving safe bottom margin so last row is never clipped

  for (const page of pages) {
    let inner = page.querySelector<HTMLElement>(".print-page-inner");
    if (!inner) {
      inner = iDoc.createElement("div");
      inner.className = "print-page-inner";
      while (page.firstChild) {
        inner.appendChild(page.firstChild);
      }
      page.appendChild(inner);
    }

    // Reset before measuring and add bottom breathing room so the last table row border is never flush with the edge
    inner.style.transform = "none";
    inner.style.width = "100%";
    inner.style.paddingBottom = "16px";
    page.style.height = "auto";

    // Account for subpixel table border / font rounding differences in SVG foreignObject and print engines
    const rowCount = inner.querySelectorAll("tr").length;
    const heightBuffer = Math.max(20, Math.ceil(rowCount * 0.6));

    const naturalW = Math.max(inner.scrollWidth, availW);
    const naturalH = inner.scrollHeight + heightBuffer;

    if (naturalH <= availH && naturalW <= availW) {
      continue;
    }

    let scale = Math.min(1, availW / naturalW, availH / naturalH);

    // Refine scale: widening the inner container to (availW / scale) gives tables more horizontal
    // room so cells wrap less, reducing scrollHeight and allowing a larger, more readable scale.
    for (let step = 0; step < 3; step++) {
      const targetWidthPx = Math.floor(availW / scale);
      inner.style.width = `${targetWidthPx}px`;

      const curW = Math.max(inner.scrollWidth, targetWidthPx);
      const curH = inner.scrollHeight + heightBuffer;

      const scaleW = availW / curW;
      const scaleH = availH / Math.max(curH, 1);
      scale = Math.min(1, scaleW, scaleH) * 0.985;
    }

    // Measure one final time at the exact width that will be rendered so text wrapping cannot change afterwards
    const finalWidthPx = Math.floor(availW / scale);
    inner.style.width = `${finalWidthPx}px`;
    const finalW = Math.max(inner.scrollWidth, finalWidthPx);
    const finalH = inner.scrollHeight + heightBuffer;
    scale = Math.min(scale, availW / finalW, availH / Math.max(finalH, 1));

    inner.style.transform = `scale(${scale})`;
    inner.style.transformOrigin = "top right";

    const scaledH = Math.ceil(finalH * scale);
    // Wrap in a container whose layout height matches the visual scaled height (+ safety buffer) without clipping
    const clipBox = iDoc.createElement("div");
    clipBox.style.cssText = `width:${availW}px;height:${scaledH}px;overflow:visible;position:relative;`;
    page.insertBefore(clipBox, inner);
    clipBox.appendChild(inner);
  }
}

// Uses hidden iframe so print works on mobile (window.open is blocked outside direct gestures).
// Waits for fonts.ready so characters don't fall back to a font that drops word spacing.
export function printHTML(innerHTML: string, title: string, options?: PrintOptions) {
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;top:0;left:-9999px;width:794px;height:1123px;border:none;";
  document.body.appendChild(iframe);
  const iDoc = iframe.contentDocument!;
  iDoc.open();
  iDoc.write(buildDoc(innerHTML, title, options));
  iDoc.close();
  iDoc.fonts.ready.then(() => {
    if (options?.paginate) {
      paginateToA4Pages(iDoc);
    }
    if (options?.fitPages) {
      fitPagesToA4(iDoc);
    }
    iframe.contentWindow!.print();
    setTimeout(() => document.body.removeChild(iframe), 2000);
  });
}

// Renders the print HTML to A4 page canvases, handing each one to `onPage` before rendering the next
// so long documents never hold every canvas in memory (mobile Safari caps total canvas memory).
// Uses a hidden same-origin iframe so the body element sits at (0,0) in its own document coordinate
// space. foreignObjectRendering routes text through the browser's native SVG layout engine, which
// correctly preserves spaces in Hebrew RTL text — html2canvas's own text renderer drops them.
async function renderPages(
  innerHTML: string,
  title: string,
  options: PrintOptions | undefined,
  onPage: (canvas: HTMLCanvasElement, index: number) => void | Promise<void>,
): Promise<void> {
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;top:0;left:0;width:794px;height:1123px;border:none;visibility:hidden;";
  document.body.appendChild(iframe);

  try {
    const iDoc = iframe.contentDocument!;
    iDoc.open();
    iDoc.write(buildDoc(innerHTML, title, options));
    iDoc.close();

    await iDoc.fonts.ready;
    await new Promise<void>((r) => setTimeout(r, 400));

    if (options?.paginate) {
      paginateToA4Pages(iDoc);
    }
    if (options?.fitPages) {
      fitPagesToA4(iDoc);
    }

    // Expand to full content height before capture
    iframe.style.height = Math.max(1123, iDoc.body.scrollHeight + 80) + "px";

    const h2c = (await import("html2canvas-pro")).default;
    const capture = (el: HTMLElement) =>
      h2c(el, { scale: 2, useCORS: true, backgroundColor: "#fff", foreignObjectRendering: true });

    const pageElements = options?.fitPages || options?.paginate
      ? Array.from(iDoc.querySelectorAll<HTMLElement>(".print-page"))
      : [];

    if (pageElements.length > 0) {
      // foreignObject capture comes out blank for anything below the first page, so show one page at
      // a time: each is then at the top of the document when captured
      pageElements.forEach((el) => { el.style.display = "none"; });
      for (let i = 0; i < pageElements.length; i++) {
        pageElements[i].style.display = "";
        const canvas = await capture(pageElements[i]);
        pageElements[i].style.display = "none";

        // Place captured page element onto a single A4 page without slicing
        const { page, ctx } = blankA4Page(canvas.width);
        const fitRatio = Math.min(1, page.height / canvas.height);
        const drawW = Math.round(canvas.width * fitRatio);
        const drawH = Math.round(canvas.height * fitRatio);
        const offsetX = Math.round((canvas.width - drawW) / 2);
        ctx.drawImage(canvas, 0, 0, canvas.width, canvas.height, offsetX, 0, drawW, drawH);
        await onPage(page, i);
      }
    } else {
      const canvas = await capture(iDoc.body);

      // Split canvas into A4 pages
      const pageCount = Math.ceil(canvas.height / a4Height(canvas.width));
      for (let i = 0; i < pageCount; i++) {
        const { page, ctx } = blankA4Page(canvas.width);
        const srcY = i * page.height;
        const srcH = Math.min(page.height, canvas.height - srcY);
        ctx.drawImage(canvas, 0, srcY, canvas.width, srcH, 0, 0, canvas.width, srcH);
        await onPage(page, i);
      }
    }
  } finally {
    document.body.removeChild(iframe);
  }
}

/** A4 is 794px wide and 1123px tall at 96dpi. */
function a4Height(width: number) {
  return Math.round((width * 1123) / 794);
}

function blankA4Page(width: number) {
  const page = document.createElement("canvas");
  page.width = width;
  page.height = a4Height(width);
  const ctx = page.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, page.width, page.height);
  return { page, ctx };
}

/** Cuts the empty area below the content. Returns null when the page is blank. */
function trimBlankBottom(canvas: HTMLCanvasElement): HTMLCanvasElement | null {
  const { width, height } = canvas;
  const pixels = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
  let last = pixels.length - 1;
  while (last >= 0 && pixels[last] > 250) last--;
  if (last < 0) return null;

  const contentBottom = Math.floor(last / 4 / width) + 1;
  const trimmed = document.createElement("canvas");
  trimmed.width = width;
  trimmed.height = Math.min(height, contentBottom + 60);
  trimmed.getContext("2d")!.drawImage(canvas, 0, 0);
  return trimmed;
}

async function buildPDF(innerHTML: string, title: string, options?: PrintOptions): Promise<Blob> {
  const { jsPDF } = await import("jspdf");
  const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();
  await renderPages(innerHTML, title, options, (page, i) => {
    if (i > 0) pdf.addPage();
    pdf.addImage(page.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, pdfW, pdfH);
  });
  return pdf.output("blob");
}

/** One PNG per page: a single tall image becomes unreadable once chat apps downscale it. */
async function buildImages(innerHTML: string, title: string, options?: PrintOptions): Promise<Blob[]> {
  const images: Blob[] = [];
  await renderPages(innerHTML, title, options, async (page) => {
    const trimmed = trimBlankBottom(page);
    if (!trimmed) return;
    const blob = await new Promise<Blob | null>((resolve) => trimmed.toBlob(resolve, "image/png"));
    if (!blob) throw new Error("image encoding failed");
    images.push(blob);
  });
  return images;
}

const hasTable = (html: string) => /<table[\s>]/i.test(html);

const XLSX_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const BLOCK_TAGS = "div,p,h1,h2,h3,h4,li";

/** Puts the document's headings and tables, in order, on one right-to-left sheet. */
async function buildExcel(innerHTML: string): Promise<Blob> {
  const XLSX = await import("xlsx");
  const doc = new DOMParser().parseFromString(innerHTML, "text/html");

  // Signatures are images, which the sheet can't hold
  doc.querySelectorAll("img").forEach((img) => img.replaceWith("[חתימה]"));
  // textContent ignores layout, so keep line breaks and neighbouring elements apart explicitly
  const BREAK = "\u0001";
  doc.querySelectorAll("br").forEach((br) => br.replaceWith(BREAK));
  doc.querySelectorAll(`td :is(${BLOCK_TAGS}), th :is(${BLOCK_TAGS})`).forEach((el) => el.append(BREAK));
  doc.querySelectorAll("span").forEach((el) => el.append(" "));
  const textOf = (node: Node) =>
    (node.textContent ?? "")
      .split(BREAK)
      .map((line) => line.replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .join("\n");

  // Every value stays a string so phone numbers keep their leading zero
  const rows: string[][] = [];
  const merges: { s: { r: number; c: number }; e: { r: number; c: number } }[] = [];
  const widths: number[] = [];

  function addTable(table: HTMLTableElement) {
    const taken = new Set<string>();
    for (const tr of Array.from(table.rows)) {
      const r = rows.length;
      const row: string[] = [];
      let c = 0;
      for (const cell of Array.from(tr.cells)) {
        while (taken.has(`${r}:${c}`)) row[c++] = "";
        const text = textOf(cell);
        row[c] = text;
        const { colSpan, rowSpan } = cell;
        if (colSpan === 1) {
          const longest = Math.max(...text.split("\n").map((line) => line.length));
          widths[c] = Math.min(60, Math.max(widths[c] ?? 8, longest + 2));
        }
        if (colSpan > 1 || rowSpan > 1) {
          const lastRow = Math.min(r + rowSpan - 1, r + table.rows.length - 1 - tr.rowIndex);
          merges.push({ s: { r, c }, e: { r: lastRow, c: c + colSpan - 1 } });
          for (let y = r + 1; y <= lastRow; y++) {
            for (let x = c; x < c + colSpan; x++) taken.add(`${y}:${x}`);
          }
        }
        for (let x = 1; x < colSpan; x++) row[c + x] = "";
        c += colSpan;
      }
      rows.push(row);
    }
    rows.push([]);
  }

  function walk(parent: Element) {
    let inline = "";
    const flush = () => {
      const text = inline.split(BREAK).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
      text.forEach((line) => rows.push([line]));
      inline = "";
    };
    for (const node of Array.from(parent.childNodes)) {
      if (node instanceof HTMLTableElement) {
        flush();
        addTable(node);
      } else if (node instanceof HTMLStyleElement) {
        continue;
      } else if (node instanceof Element && (node.matches(BLOCK_TAGS) || node.querySelector("table"))) {
        flush();
        walk(node);
      } else {
        inline += node.textContent ?? "";
      }
    }
    flush();
  }
  walk(doc.body);

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!merges"] = merges;
  sheet["!cols"] = Array.from(widths, (wch) => ({ wch: wch ?? 8 }));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "גיליון 1");
  book.Workbook = { Views: [{ RTL: true }] };
  return new Blob([XLSX.write(book, { type: "array", bookType: "xlsx" })], { type: XLSX_TYPE });
}

function downloadFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export type ShareFormat = "pdf" | "image" | "excel";

/** Builds the file(s) and opens the device share sheet, or downloads them where sharing isn't available. */
export async function shareDocument(
  format: ShareFormat,
  innerHTML: string,
  title: string,
  options?: PrintOptions,
): Promise<void> {
  const name = title.replace(/[<>:"/\\|?*]/g, "").trim() || "טופס";
  let files: File[];
  if (format === "pdf") {
    files = [new File([await buildPDF(innerHTML, title, options)], `${name}.pdf`, { type: "application/pdf" })];
  } else if (format === "excel") {
    files = [new File([await buildExcel(innerHTML)], `${name}.xlsx`, { type: XLSX_TYPE })];
  } else {
    const images = await buildImages(innerHTML, title, options);
    files = images.map((blob, i) =>
      new File([blob], images.length > 1 ? `${name} - ${i + 1}.png` : `${name}.png`, { type: "image/png" }));
  }

  if (typeof navigator.canShare === "function" && navigator.canShare({ files })) {
    try {
      // Files only: Safari shares `title` as a separate item, so "Copy" would put two items
      // on the clipboard. The filename already carries the title.
      await navigator.share({ files });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return; // closed by the user
      // Otherwise (e.g. the tap expired while a long document rendered) fall back to downloading
    }
  }
  files.forEach(downloadFile);
}

// ─── Component ────────────────────────────────────────────────────────────────

const SHARE_FORMATS = [
  { format: "pdf", label: "PDF", hint: "להדפסה ולשליחה רשמית", Icon: FileText },
  { format: "image", label: "תמונה", hint: "לצפייה מהירה בוואטסאפ", Icon: ImageIcon },
  { format: "excel", label: "Excel", hint: "טבלה לעריכה", Icon: FileSpreadsheet },
] as const;

type ShareMenuProps = PrintOptions & {
  title: string;
  getHTML: () => string;
  /** Replaces the default outline-button look. */
  className?: string;
  iconClassName?: string;
  /** Shows only the icon; `label` becomes its accessible name. */
  iconOnly?: boolean;
  label?: string;
  onDone?: () => void;
};

/** Share button that lets the user pick the file format. */
export function ShareMenu({
  title, getHTML, fitPages, paginate, className, iconClassName = "w-4 h-4", iconOnly, label = "שתף", onDone,
}: ShareMenuProps) {
  const [loading, setLoading] = useState(false);
  const [canExcel, setCanExcel] = useState(false);

  async function handleShare(format: ShareFormat) {
    setLoading(true);
    try {
      await shareDocument(format, getHTML(), title, { fitPages, paginate });
      onDone?.();
    } catch (e) {
      console.error("share failed", e);
      alert("הכנת הקובץ לשיתוף נכשלה. נסו שוב.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Menu.Root onOpenChange={(open) => { if (open) setCanExcel(hasTable(getHTML())); }}>
      <Menu.Trigger
        disabled={loading}
        className={className}
        render={className ? undefined : <Button variant="outline" size="sm" />}
        title={iconOnly ? label : undefined}
        aria-label={iconOnly ? label : undefined}
      >
        {loading
          ? <LoaderCircle className={`${iconClassName} shrink-0 animate-spin`} />
          : <Share2 className={`${iconClassName} shrink-0`} />}
        {!iconOnly && (loading ? "מכין..." : label)}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="z-[60] outline-none" sideOffset={4} align="start">
          <Menu.Popup
            dir="rtl"
            className="min-w-52 rounded-lg border border-border bg-popover p-1 text-popover-foreground shadow-lg outline-none"
          >
            {SHARE_FORMATS.filter((f) => f.format !== "excel" || canExcel).map(({ format, label: name, hint, Icon }) => (
              <Menu.Item
                key={format}
                onClick={() => handleShare(format)}
                className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-right outline-none select-none data-highlighted:bg-muted"
              >
                <Icon className="w-4 h-4 shrink-0 text-primary" />
                <span className="flex flex-col">
                  <span className="text-sm font-medium">{name}</span>
                  <span className="text-xs text-muted-foreground">{hint}</span>
                </span>
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

type Props = {
  title: string;
  getHTML: () => string;
  fitPages?: boolean;
  paginate?: boolean;
};

export function AppendixActions({ title, getHTML, fitPages, paginate }: Props) {
  return (
    <div className="flex items-center gap-2 mt-6 pt-4 border-t border-border">
      <Button variant="outline" size="sm" onClick={() => printHTML(getHTML(), title, { fitPages, paginate })}>
        <svg className="w-4 h-4 ml-1.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
        </svg>
        הדפס
      </Button>
      <ShareMenu title={title} getHTML={getHTML} fitPages={fitPages} paginate={paginate} />
    </div>
  );
}
