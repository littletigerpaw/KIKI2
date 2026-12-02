"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import type { MyClock } from "./types";

// The signed-in person's time clock for one business. Every place that shows it (the bar at
// the top, the Time clock tab) reloads when any of them punches in or out.
const CHANGED = "kiki:clock-changed";
export const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

export function useMyClock(businessId: string) {
  const [clock, setClock] = useState<MyClock>();
  const [error, setError] = useState<string>();

  const load = useCallback(() => {
    api<MyClock>(`/businesses/${businessId}/timeclock/me?tz=${encodeURIComponent(timeZone())}`).then(
      (c) => {
        setClock(c);
        setError(undefined);
      },
      (e: Error) => setError(e.message),
    );
  }, [businessId]);

  useEffect(() => {
    load();
    window.addEventListener(CHANGED, load);
    return () => window.removeEventListener(CHANGED, load);
  }, [load]);

  const punch = useCallback(
    async (direction: "in" | "out", note?: string) => {
      await api(`/businesses/${businessId}/timeclock/punch-${direction}`, {
        method: "POST",
        body: JSON.stringify({ note: note?.trim() || null }),
      });
      window.dispatchEvent(new Event(CHANGED));
    },
    [businessId],
  );

  return { clock, error, punch, reload: () => window.dispatchEvent(new Event(CHANGED)) };
}

/** Re-renders every `ms` so running timers tick. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

/** 750 → "12h 30m". */
export function hours(minutes: number) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h ? `${h}h ${String(m).padStart(2, "0")}m` : `${m}m`;
}

/** Seconds since a time → "2:05:09". */
export function elapsed(since: string, now: number) {
  const total = Math.max(0, Math.floor((now - new Date(since).getTime()) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export const timeOfDay = (iso: string) => new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
