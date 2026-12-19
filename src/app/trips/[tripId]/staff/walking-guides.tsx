"use client";

import { useState } from "react";
import type { WalkingGuide } from "@/lib/types";
import { normalizeName } from "@/lib/vav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

export type Guide = WalkingGuide & { id: string };

// ─── Add / edit dialog ───────────────────────────────────────────────────────

type DialogProps = {
  guide: Guide | null;
  guides: Guide[];
  onSave: (id: string | null, data: WalkingGuide) => Promise<boolean>;
  onClose: () => void;
};

function GuideDialog({ guide, guides, onSave, onClose }: DialogProps) {
  const [name, setName] = useState(guide?.name ?? "");
  const [phone, setPhone] = useState(guide?.phone ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = normalizeName(name);
    if (!cleanName) return;
    if (guides.some((g) => g.id !== guide?.id && normalizeName(g.name) === cleanName)) {
      setError("כבר יש ברשימה מדריך בשם הזה.");
      return;
    }
    setSaving(true);
    const saved = await onSave(guide?.id ?? null, { name: cleanName, phone: phone.trim() });
    setSaving(false);
    if (saved) onClose();
    else setError("השמירה נכשלה. בדקו את החיבור ונסו שוב.");
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-sm" dir="rtl" showCloseButton={false}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{guide ? "עריכת מדריך" : "הוספת מדריך"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="guide-name">שם מלא</Label>
            <Input id="guide-name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="guide-phone">טלפון</Label>
            <Input
              id="guide-phone"
              type="tel"
              placeholder="050-0000000"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={onClose}>ביטול</Button>
            <Button type="submit" disabled={saving || !name.trim()}>
              {saving ? "שומר..." : guide ? "עדכן" : "הוסף"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Guides list ─────────────────────────────────────────────────────────────

type SectionProps = {
  guides: Guide[];
  importing: boolean;
  notice: string;
  onImport: () => void;
  onSave: (id: string | null, data: WalkingGuide) => Promise<boolean>;
  onDelete: (guide: Guide) => void;
};

export function GuidesSection({ guides, importing, notice, onImport, onSave, onDelete }: SectionProps) {
  const [dialog, setDialog] = useState<{ guide: Guide | null } | null>(null);

  return (
    <div className="mb-4 bg-card rounded-[var(--radius)] border border-border shadow-[var(--shadow-card)] px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-foreground">מדריכים</h3>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" onClick={onImport} disabled={importing}>
            {importing ? "מייבא..." : "ייבא מטבלת שליטה"}
          </Button>
          <Button type="button" variant="outline" size="sm" onClick={() => setDialog({ guide: null })}>
            + הוסף מדריך
          </Button>
        </div>
      </div>

      {guides.length === 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">אין עדיין מדריכים</p>
      ) : (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {guides.map((guide) => (
            <li key={guide.id} className="inline-flex items-center gap-1 rounded-full bg-muted py-1 pr-2.5 pl-1 text-xs">
              <button
                type="button"
                onClick={() => setDialog({ guide })}
                aria-label={`ערוך את ${guide.name}`}
                className="inline-flex items-center gap-1.5 text-foreground hover:text-primary transition-colors"
              >
                {guide.name}
                {guide.phone && (
                  <span dir="ltr" className="inline-block text-muted-foreground">{guide.phone}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => onDelete(guide)}
                aria-label={`מחק את ${guide.name}`}
                className="w-5 h-5 rounded-full text-muted-foreground hover:text-destructive transition-colors"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {notice && <p role="status" className="mt-2 text-xs text-muted-foreground">{notice}</p>}

      {dialog && (
        <GuideDialog
          guide={dialog.guide}
          guides={guides}
          onSave={onSave}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
