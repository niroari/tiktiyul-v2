"use client";

import { useSyncExternalStore } from "react";

/**
 * Where WhatsApp is opened directly: phones and tablets, and the site installed as an app on a
 * computer. There the share page (wa.me) opens in a separate window that may never reach WhatsApp.
 * In a regular browser on a computer the share page also offers WhatsApp Web, so it stays.
 */
function opensAppDirectly() {
  const ua = navigator.userAgent;
  const mobile = /Android|iPhone|iPad|iPod/.test(ua)
    || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1); // iPads report "Macintosh"
  return mobile
    || (/Macintosh|Windows/.test(ua) && window.matchMedia("(display-mode: standalone)").matches);
}

export function openWhatsApp(text: string) {
  const query = `text=${encodeURIComponent(text)}`;
  if (!opensAppDirectly()) {
    window.open(`https://wa.me/?${query}`, "_blank");
    return;
  }

  // The page is hidden or loses focus when WhatsApp, or the browser's permission prompt, comes
  // up. If that doesn't happen, the user can paste the text instead: after a failed launch the
  // browser blocks both opening the share page and copying, so the copy is made now, while the
  // click still allows it.
  const copying = Promise.resolve(navigator.clipboard?.writeText(text).then(() => true, () => false));
  const stop = () => {
    clearTimeout(onFailure);
    window.removeEventListener("blur", stop);
    window.removeEventListener("pagehide", stop);
    document.removeEventListener("visibilitychange", stop);
  };
  const onFailure = setTimeout(async () => {
    stop();
    window.alert(await copying
      ? "וואטסאפ לא נפתח? ההודעה הועתקה, ואפשר להדביק אותה בוואטסאפ."
      : "וואטסאפ לא נפתח? אפשר להעתיק את ההודעה ולהדביק אותה בוואטסאפ.");
  }, 2500);
  window.addEventListener("blur", stop);
  window.addEventListener("pagehide", stop);
  document.addEventListener("visibilitychange", stop);
  window.location.href = `whatsapp://send?${query}`;
}

// ─── Shared template: one wording for many links ──────────────────────────────
// Saved per trip on this device. Every component using the same key stays in sync.

const LINK = "קישור";
const memory = new Map<string, string | null>();
const listeners = new Set<() => void>();

function read(key: string): string | null {
  if (!memory.has(key)) {
    let saved: string | null = null;
    try { saved = localStorage.getItem(key); } catch { /* storage unavailable — keep in memory only */ }
    memory.set(key, saved);
  }
  return memory.get(key) ?? null;
}

function write(key: string, value: string | null) {
  memory.set(key, value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch { /* storage unavailable — keep in memory only */ }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

/** Replace {name} placeholders. The link is appended if its placeholder was deleted. */
export function fillTemplate(template: string, values: Record<string, string>): string {
  const text = template.replace(/\{([^{}]+)\}/g, (match, name: string) => values[name.trim()] ?? match);
  const link = values[LINK];
  return link && !text.includes(link) ? `${text.trimEnd()}\n${link}` : text;
}

export function useMessageTemplate(tripId: string, kind: "class-edit" | "room-fill" | "trip-view" | "bus-check" | "signature-staff" | "signature-parents", defaultText: string) {
  const key = `message-template:${tripId}:${kind}`;
  const custom = useSyncExternalStore(subscribe, () => read(key), () => null);
  return {
    template: custom ?? defaultText,
    isCustom: custom !== null && custom !== defaultText,
    setTemplate: (text: string) => write(key, text),
    reset: () => write(key, null),
  };
}

export function MessageTemplateEditor({ message, values, description, rows = 5 }: {
  message: ReturnType<typeof useMessageTemplate>;
  values: Record<string, string>; // sample values for the preview; keys are the available placeholders
  description: string;
  rows?: number;
}) {
  return (
    <div className="space-y-1.5 text-right">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-foreground">נוסח ההודעה לוואטסאפ</span>
        {message.isCustom && (
          <button type="button" onClick={message.reset} className="text-xs text-primary hover:text-primary/80 transition-colors">
            ↺ חזרה לנוסח המקורי
          </button>
        )}
      </div>
      <textarea
        value={message.template}
        onChange={(e) => message.setTemplate(e.target.value)}
        rows={rows}
        dir="rtl"
        aria-label="נוסח ההודעה לוואטסאפ"
        className="w-full text-base sm:text-xs leading-relaxed border border-border rounded-[var(--radius-sm)] px-3 py-2 bg-white focus:outline-none focus:border-primary resize-y"
      />
      <p className="text-[11px] text-muted-foreground">
        {description} {Object.keys(values).map((k) => `{${k}}`).join(" ")} יוחלפו אוטומטית בפרטים הנכונים.
      </p>
      <details className="text-xs">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">תצוגה מקדימה</summary>
        <div className="mt-1.5 bg-[#eef8f3] border border-emerald-200/70 rounded-[var(--radius-sm)] p-2.5 whitespace-pre-wrap break-words text-emerald-950">
          {fillTemplate(message.template, values)}
        </div>
      </details>
    </div>
  );
}

// ─── One-off draft: generated text the user may override before sending ────────

export type MessageDrafts = Record<string, { text: string; base: string }>;

export function MessageDraftField({ id, generated, drafts, onChange, rows = 10, className = "" }: {
  id: string;
  generated: string;
  drafts: MessageDrafts;
  onChange: (drafts: MessageDrafts) => void;
  rows?: number;
  className?: string;
}) {
  const draft = drafts[id];
  return (
    <div className="space-y-1">
      <textarea
        value={draft?.text ?? generated}
        onChange={(e) => onChange({ ...drafts, [id]: { text: e.target.value, base: draft?.base ?? generated } })}
        rows={rows}
        dir="rtl"
        aria-label="תוכן ההודעה"
        className={`w-full text-base sm:text-xs leading-relaxed border border-border rounded-[var(--radius-sm)] p-3 focus:outline-none focus:border-primary resize-y font-sans ${className}`}
      />
      <div className="flex items-center justify-between gap-2 text-[11px]">
        {draft && draft.base !== generated ? (
          <span className="text-amber-700">⚠️ הנתונים השתנו מאז העריכה, וההודעה לא עודכנה בהתאם.</span>
        ) : (
          <span className="text-muted-foreground">אפשר לערוך את הטקסט לפני השליחה.</span>
        )}
        {draft && (
          <button
            type="button"
            onClick={() => {
              const rest = { ...drafts };
              delete rest[id];
              onChange(rest);
            }}
            className="text-primary hover:text-primary/80 transition-colors whitespace-nowrap"
          >
            ↺ חזרה לנוסח האוטומטי
          </button>
        )}
      </div>
    </div>
  );
}
