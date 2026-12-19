"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  mergePatch, subtractPatch,
  type BusCheckError, type BusCheckUpdate, type BusCheckView, type BusView, type InspectorPatch,
} from "@/lib/bus-check";
import { readJson, useHydrated, useLocalJson, writeJson } from "@/lib/local-json";

const POLL_MS = 10_000;
const SEND_DELAY_MS = 700;
const TIMEOUT_MS = 12_000;

export type Inspector = { device: string; name: string; role: string; phone: string };
export type LinkProblem = "invalid" | "expired";
export type Conflict = "removed" | "signed" | "taken";

/** Changes to one bus that the server hasn't confirmed. Kept on the phone until it does. */
type Unsent = {
  patch: InspectorPatch;
  signature?: string;
  takeover?: boolean;
  reopen?: boolean;
  release?: boolean;
  conflict?: Conflict; // refused by the server; waits for the inspector's decision
};
type Outbox = Record<string, Unsent>;

const INSPECTOR_KEY = "bus-check:inspector";
const viewKey = (token: string) => `bus-check:${token}:view`;
const outboxKey = (token: string) => `bus-check:${token}:unsent`;

const CONFLICTS: BusCheckError[] = ["removed", "signed", "taken"];

/** The bus as this inspector sees it: the server's version plus what is still on the phone. */
function withUnsent(bus: BusView, unsent: Unsent | undefined, me: Inspector | null): BusView {
  if (!unsent || unsent.conflict) return bus;
  if (unsent.release) return { ...bus, claimedBy: null, mine: false };
  const { checks, ...fields } = unsent.patch;
  return {
    ...bus,
    ...fields,
    checks: bus.checks.map((v, i) => checks?.[i] ?? v),
    claimedBy: me?.name ?? bus.claimedBy,
    mine: true,
    signed: unsent.signature ? true : unsent.reopen ? false : bus.signed,
  };
}

export function useInspection(token: string) {
  const hydrated = useHydrated();
  const [me, setMe] = useLocalJson<Inspector>(INSPECTOR_KEY);
  const [view, setView] = useLocalJson<BusCheckView>(viewKey(token));
  const [outbox] = useLocalJson<Outbox>(outboxKey(token));
  const [problem, setProblem] = useState<LinkProblem | null>(null);
  const [offline, setOffline] = useState(false);
  const [loading, setLoading] = useState(true);
  const running = useRef(false);
  const again = useRef(false); // something was queued while a run was in progress
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  // Read from storage rather than from a render, so a change made while sending isn't lost.
  const readOutbox = useCallback(() => (readJson(outboxKey(token)) as Outbox | null) ?? {}, [token]);
  const writeUnsent = useCallback((busId: string, next: Unsent | null) => {
    const { [busId]: _old, ...rest } = readOutbox();
    void _old;
    const all = next ? { ...rest, [busId]: next } : rest;
    writeJson(outboxKey(token), Object.keys(all).length ? all : null);
  }, [token, readOutbox]);

  const request = useCallback(async (device: string, update?: BusCheckUpdate): Promise<BusCheckView | { error: BusCheckError }> => {
    const res = await fetch(`/api/bus-check/${encodeURIComponent(token)}`, {
      method: update ? "PATCH" : "GET",
      cache: "no-store",
      headers: { "x-device": device, ...(update ? { "Content-Type": "application/json" } : {}) },
      ...(update ? { body: JSON.stringify(update) } : {}),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const body = (await res.json()) as BusCheckView | { error: BusCheckError };
    if ("error" in body ? body.error === "server" : !res.ok) throw new Error(`HTTP ${res.status}`);
    return body;
  }, [token]);

  /** Sends what is waiting, then fetches the latest state. One run at a time. */
  const sync = useCallback(async function run(): Promise<void> {
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    again.current = false;
    clearTimeout(timer.current);
    const inspector = readJson(INSPECTOR_KEY) as Inspector | null;
    const accept = (body: BusCheckView | { error: BusCheckError }): boolean => {
      if (!("error" in body)) {
        setView(body);
        return true;
      }
      if (body.error === "invalid" || body.error === "expired") {
        setProblem(body.error);
        writeJson(viewKey(token), null);
        writeJson(outboxKey(token), null);
      }
      return false;
    };

    try {
      let fresh = false;
      for (;;) {
        const next = inspector && Object.entries(readOutbox()).find(([, u]) => !u.conflict);
        if (!next) break;
        const [busId, sent] = next;
        const body = await request(inspector.device, {
          busId, device: inspector.device, name: inspector.name,
          patch: sent.patch, signature: sent.signature,
          takeover: sent.takeover, reopen: sent.reopen, release: sent.release,
        });
        const now = readOutbox()[busId]; // may have grown while the request was on its way
        if ("error" in body) {
          if (!accept(body) && (body.error === "invalid" || body.error === "expired")) return;
          if (body.error === "bad-request") throw new Error("rejected update");
          if (sent.release || !now) writeUnsent(busId, null);
          else if (CONFLICTS.includes(body.error)) writeUnsent(busId, { ...now, conflict: body.error as Conflict });
          fresh = false;
          continue;
        }
        const patch = now ? subtractPatch(now.patch, sent.patch) : {};
        const left: Unsent = {
          patch,
          ...(now?.signature && now.signature !== sent.signature ? { signature: now.signature } : {}),
          ...(now?.reopen && !sent.reopen ? { reopen: true } : {}),
          ...(now?.release && !sent.release ? { release: true } : {}),
        };
        writeUnsent(busId, Object.keys(patch).length || left.signature || left.reopen || left.release ? left : null);
        setView(body);
        fresh = true;
      }
      if (!fresh) accept(await request(inspector?.device ?? ""));
      setOffline(false);
    } catch (e) {
      console.warn("bus check sync failed:", e);
      setOffline(true);
    } finally {
      running.current = false;
      setLoading(false);
      if (again.current) timer.current = setTimeout(run, 0);
    }
  }, [token, request, readOutbox, writeUnsent, setView]);

  useEffect(() => {
    const syncIfVisible = () => { if (document.visibilityState === "visible") sync(); };
    syncIfVisible();
    const poll = setInterval(syncIfVisible, POLL_MS);
    document.addEventListener("visibilitychange", syncIfVisible);
    window.addEventListener("online", syncIfVisible);
    return () => {
      clearInterval(poll);
      clearTimeout(timer.current);
      document.removeEventListener("visibilitychange", syncIfVisible);
      window.removeEventListener("online", syncIfVisible);
    };
  }, [sync]);

  const queue = useCallback((busId: string, change: Partial<Unsent>, delay = SEND_DELAY_MS) => {
    const old = readOutbox()[busId];
    const { release: _release, ...kept } = old ?? { patch: {} };
    void _release;
    writeUnsent(busId, { ...kept, ...change, patch: mergePatch(kept.patch, change.patch ?? {}) });
    clearTimeout(timer.current);
    timer.current = setTimeout(sync, delay);
  }, [readOutbox, writeUnsent, sync]);

  const buses = useMemo(
    () => (view?.buses ?? []).map((bus) => ({
      ...withUnsent(bus, outbox?.[bus.id], me),
      unsent: !!outbox?.[bus.id],
      conflict: outbox?.[bus.id]?.conflict ?? null,
    })),
    [view, outbox, me],
  );

  function myDetails(): InspectorPatch {
    return me ? { inspectorName: me.name, inspectorRole: me.role, inspectorPhone: me.phone } : {};
  }

  return {
    hydrated, me, view, buses, problem, offline, loading,
    unsentCount: Object.values(outbox ?? {}).filter((u) => !u.conflict).length,
    conflictCount: Object.values(outbox ?? {}).filter((u) => u.conflict).length,
    refresh: sync,
    saveMe: (details: Omit<Inspector, "device">) => {
      setMe({ device: me?.device ?? crypto.randomUUID(), ...details });
    },
    /** Start checking a bus. `takeover` replaces whoever is checking it now. */
    start: (busId: string, takeover = false) =>
      queue(busId, { patch: myDetails(), conflict: undefined, ...(takeover ? { takeover: true } : {}) }, 0),
    change: (busId: string, patch: InspectorPatch) => queue(busId, { patch }),
    sign: (busId: string, signature: string) => queue(busId, { signature, reopen: undefined, patch: myDetails() }, 0),
    reopen: (busId: string) => queue(busId, { reopen: true, signature: undefined }, 0),
    /** Give back a bus that was opened but not touched. */
    release: (busId: string) => {
      writeUnsent(busId, { patch: {}, release: true });
      clearTimeout(timer.current);
      timer.current = setTimeout(sync, 0);
    },
    /** Drop my unsent changes and go back to the server's version. */
    discard: (busId: string) => { writeUnsent(busId, null); sync(); },
  };
}

export type InspectionBus = ReturnType<typeof useInspection>["buses"][number];
