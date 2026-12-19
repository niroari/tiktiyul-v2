"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { deleteField } from "firebase/firestore";
import { saveAppendix, subscribeToAppendix } from "@/lib/firestore/appendix";
import { applyPatch, isLegacyBusCheck, mergePatch, parseBusCheck, toStoredBus, type BusEntry, type BusPatch } from "@/lib/bus-check";

type Patches = Record<string, BusPatch>;
type Status = "idle" | "saving" | "saved" | "error";

const APPENDIX = "bus-check";

function mergeAll(first: Patches, next: Patches): Patches {
  const merged = { ...first };
  for (const [id, patch] of Object.entries(next)) merged[id] = mergePatch(merged[id], patch);
  return merged;
}

/**
 * Live bus inspections. Every save writes only the fields that changed, so people checking
 * at the same time don't overwrite each other.
 */
export function useBusCheck(tripId: string) {
  const [raw, setRaw] = useState<Record<string, unknown> | null>(null);
  const [overlay, setOverlay] = useState<Patches>({}); // edits the subscription hasn't delivered yet
  const [status, setStatus] = useState<Status>("idle");
  const latest = useRef<Record<string, unknown> | null>(null);
  const unsaved = useRef<Patches>({});
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => subscribeToAppendix(tripId, APPENDIX, (data) => {
    latest.current = data;
    setRaw(data);
    setOverlay(unsaved.current); // whatever was already saved is part of `data` now
  }), [tripId]);

  const buses = useMemo(() => parseBusCheck(raw).map((b) => applyPatch(b, overlay[b.id])), [raw, overlay]);

  const write = useCallback(async (patches: Patches, added: BusEntry[] = [], removedId?: string) => {
    const current = parseBusCheck(latest.current);
    const full = Object.fromEntries(added.map((b) => [b.id, toStoredBus(b)]));
    // A document in the old array shape is converted as a whole, once.
    const data = isLegacyBusCheck(latest.current)
      ? {
          items: {
            ...Object.fromEntries(current.filter((b) => b.id !== removedId).map((b) => [b.id, toStoredBus(applyPatch(b, patches[b.id]))])),
            ...full,
          },
          buses: deleteField(),
        }
      : { items: { ...patches, ...full, ...(removedId ? { [removedId]: deleteField() } : {}) } };

    setStatus("saving");
    try {
      await saveAppendix(tripId, APPENDIX, data);
      setStatus("saved");
    } catch (e) {
      console.error("saving bus check failed:", e);
      unsaved.current = mergeAll(patches, unsaved.current); // goes out with the next edit
      setOverlay(unsaved.current);
      setStatus("error");
    }
  }, [tripId]);

  /** Pending edits go out together with an added or removed bus, so a conversion happens in one write. */
  const flush = useCallback((added?: BusEntry[], removedId?: string) => {
    clearTimeout(timer.current);
    const patches = { ...unsaved.current };
    if (removedId) delete patches[removedId];
    if (!added && !removedId && Object.keys(patches).length === 0) return;
    unsaved.current = {};
    write(patches, added, removedId);
  }, [write]);

  useEffect(() => {
    const onHide = () => flush();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      flush();
    };
  }, [flush]);

  useEffect(() => {
    if (status !== "saved") return;
    const t = setTimeout(() => setStatus("idle"), 2000);
    return () => clearTimeout(t);
  }, [status]);

  function updateBus(id: string, patch: BusPatch) {
    unsaved.current = mergeAll(unsaved.current, { [id]: patch });
    setOverlay((prev) => mergeAll(prev, { [id]: patch }));
    setStatus("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(() => flush(), 800);
  }

  function addBuses(added: BusEntry[]) {
    flush(added);
  }

  function removeBus(id: string) {
    flush(undefined, id);
  }

  return { buses, status, updateBus, addBuses, removeBus };
}
