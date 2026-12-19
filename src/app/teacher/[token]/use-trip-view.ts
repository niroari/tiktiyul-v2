"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { TripViewData } from "@/lib/trip-view";
import { useHydrated, useLocalJson, writeJson } from "@/lib/local-json";
import { isPageSaved, savePageForOffline } from "./offline-page";

const REFRESH_MS = 2 * 60_000;
const TIMEOUT_MS = 12_000;

export type Snapshot = { data: TripViewData; fetchedAt: number };
export type LinkProblem = "invalid" | "expired";

export const storageKey = {
  data:    (token: string) => `teacher:${token}:data`,
  marks:   (token: string) => `teacher:${token}:marks`,
  history: (token: string) => `teacher:${token}:history`,
};

function forget(token: string) {
  Object.values(storageKey).forEach((key) => writeJson(key(token), null));
}

/** Latest trip data: shown at once from the phone, then refreshed whenever there is a connection. */
export function useTripView(token: string) {
  const hydrated = useHydrated();
  const [snapshot, setSnapshot] = useLocalJson<Snapshot>(storageKey.data(token));
  const [problem, setProblem] = useState<LinkProblem | null>(null);
  const [failed, setFailed] = useState(false);        // last refresh didn't reach the server
  const [refreshing, setRefreshing] = useState(true);
  const [offlineReady, setOfflineReady] = useState(false);
  const inFlight = useRef(false);
  const pageSaved = useRef(false);

  const load = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const res = await fetch(`/api/trip-view/${encodeURIComponent(token)}`, {
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body = (await res.json()) as TripViewData | { error: string };
      if ("error" in body) {
        if (body.error !== "invalid" && body.error !== "expired") throw new Error(body.error);
        forget(token);
        setProblem(body.error);
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);

      const dataSaved = setSnapshot({ data: body, fetchedAt: Date.now() });
      setProblem(null);
      setFailed(false);
      setRefreshing(false);

      const path = window.location.pathname;
      if (!pageSaved.current && process.env.NODE_ENV === "production") {
        try {
          await savePageForOffline(path);
          pageSaved.current = true;
          navigator.storage?.persist?.().catch(() => {});
        } catch (e) {
          console.error("saving the page for offline use failed:", e);
        }
      }
      setOfflineReady(dataSaved && (await isPageSaved(path).catch(() => false)));
    } catch (e) {
      console.warn("trip view refresh failed:", e);
      setFailed(true);
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  }, [token, setSnapshot]);

  const refresh = useCallback(() => {
    setRefreshing(true);
    load();
  }, [load]);

  useEffect(() => {
    const refreshIfVisible = () => { if (document.visibilityState === "visible") load(); };
    refreshIfVisible();
    const timer = setInterval(refreshIfVisible, REFRESH_MS);
    document.addEventListener("visibilitychange", refreshIfVisible);
    window.addEventListener("online", refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
      window.removeEventListener("online", refreshIfVisible);
    };
  }, [load]);

  // A phone that stays offline past the end of the trip must not keep the students' details.
  const expiresAt = snapshot?.data.expiresAt;
  useEffect(() => {
    if (expiresAt && new Date(expiresAt).getTime() < Date.now()) forget(token);
  }, [expiresAt, token]);

  return { hydrated, snapshot, problem, failed, refreshing, offlineReady, refresh };
}
