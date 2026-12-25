"use client";

import { useCallback, useSyncExternalStore } from "react";

const SAVED_EVENT = "indie:draft-saved-time";

function readSavedTime(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Persist and broadcast the draft's saved time so a server refresh/remount keeps it. */
export function recordDraftSavedTime(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
    window.dispatchEvent(new Event(SAVED_EVENT));
  } catch {
    // sessionStorage unavailable (private mode); in-memory state still shows for this mount.
  }
}

/**
 * Reads the saved time for a draft from sessionStorage with a server snapshot
 * of null, so SSR/hydration stays deterministic while a client remount restores
 * the confirmation message without setState-in-effect.
 */
export function useDraftSavedTime(key: string | null | undefined): string | null {
  const subscribe = useCallback(
    (onChange: () => void) => {
      if (!key) return () => {};
      window.addEventListener(SAVED_EVENT, onChange);
      window.addEventListener("storage", onChange);
      return () => {
        window.removeEventListener(SAVED_EVENT, onChange);
        window.removeEventListener("storage", onChange);
      };
    },
    [key],
  );
  const getSnapshot = useCallback(() => (key ? readSavedTime(key) : null), [key]);
  const getServerSnapshot = useCallback(() => null, []);
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
