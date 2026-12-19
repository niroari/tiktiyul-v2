"use client";

import { useCallback, useSyncExternalStore } from "react";

// JSON values in localStorage, shared between components and open tabs.

const memory = new Map<string, unknown>();
const listeners = new Set<() => void>();

export function readJson(key: string): unknown {
  if (!memory.has(key)) {
    let value: unknown = null;
    try { value = JSON.parse(localStorage.getItem(key) ?? "null"); } catch { /* unavailable or corrupt */ }
    memory.set(key, value);
  }
  return memory.get(key);
}

/** Returns false when the value could only be kept in memory (storage full or blocked). */
export function writeJson(key: string, value: unknown): boolean {
  let saved = true;
  memory.set(key, value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    saved = false;
  }
  listeners.forEach((l) => l());
  return saved;
}

function onStorage(e: StorageEvent) {
  if (e.key === null) memory.clear();
  else memory.delete(e.key);
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

export function useLocalJson<T>(key: string): [T | null, (value: T | null) => boolean] {
  const value = useSyncExternalStore(subscribe, () => readJson(key), () => null) as T | null;
  const set = useCallback((next: T | null) => writeJson(key, next), [key]);
  return [value, set];
}

const noop = () => () => {};

/** False on the server and during hydration, when localStorage can't be read yet. */
export function useHydrated(): boolean {
  return useSyncExternalStore(noop, () => true, () => false);
}
