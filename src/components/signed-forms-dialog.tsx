"use client";

import { useCallback, useRef, useState } from "react";
import { esc } from "@/lib/print/build-trip-html";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const PAGE_WIDTH = 794; // px — A4 at 96dpi

/** One A4 page per form. On screen the pages are separated by a gap; in print by page breaks. */
function buildFormsDoc(forms: string[], title: string): string {
  return `<!DOCTYPE html>
<html lang="he" dir="rtl">
<head>
<meta charset="UTF-8"/>
<title>${esc(title)}</title>
<style>
@page { size: A4 portrait; margin: 20mm 15mm; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: 'David', Arial, sans-serif; direction: rtl; background: #fff; font-size: 13px; line-height: 1.6; }
.form-page { padding: 12mm 15mm; }
.form-page + .form-page { border-top: 12px solid #e5e7eb; }
@media print {
  html, body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .form-page { padding: 0; break-inside: avoid; }
  .form-page + .form-page { border-top: none; break-before: page; }
}
</style>
</head>
<body>${forms.map((form) => `<div class="form-page">${form}</div>`).join("")}</body>
</html>`;
}

type Props = {
  open:         boolean;
  onOpenChange: (open: boolean) => void;
  title:        string;
  forms:        string[]; // inner HTML of each signed form
};

// The dialog unmounts its content on close, so the viewer's state resets on every open.
export function SignedFormsDialog({ open, onOpenChange, title, forms }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl" dir="rtl">
        <DialogHeader>
          <DialogTitle className="pr-8 leading-snug">{title}</DialogTitle>
        </DialogHeader>
        <Viewer title={title} html={buildFormsDoc(forms, title)} />
      </DialogContent>
    </Dialog>
  );
}

function Viewer({ title, html }: { title: string; html: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [scale, setScale] = useState(1);

  // Shrink the A4 page to the dialog's width, so it keeps its printed layout on a phone
  const containerRef = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(() => setScale(Math.min(1, el.clientWidth / PAGE_WIDTH)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Prints the displayed document itself: no popup to be blocked, and paper matches the screen
  function print() {
    iframeRef.current?.contentWindow?.print();
  }

  return (
    <div className="space-y-3 min-w-0">
      <div ref={containerRef} className="h-[70vh] overflow-hidden rounded border border-border bg-white" dir="ltr">
        {/* onLoad fires only after the stamp and signature images have loaded */}
        <iframe
          ref={iframeRef}
          title={title}
          srcDoc={html}
          sandbox="allow-same-origin allow-modals"
          onLoad={() => setReady(true)}
          className="block border-0 mx-auto"
          style={{
            width: scale < 1 ? PAGE_WIDTH : "100%",
            height: `${100 / scale}%`,
            transform: `scale(${scale})`,
            transformOrigin: "top left",
          }}
        />
      </div>
      <Button onClick={print} disabled={!ready}>הדפסה</Button>
    </div>
  );
}
