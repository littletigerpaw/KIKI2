"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";

export interface ScreenStatus { id: string; code: string | null; paired: boolean; online: boolean; tip_cents: number | null; signed: boolean }
export type ScreenState = Record<string, unknown> & { phase: string };

/** The Register's link to its customer screen: pairing, what it shows, and the customer's answers. */
export function useCustomerScreen(businessId: string) {
  const key = `kiki-register-display:${businessId}`;
  const [id, setId] = useState<string | null>(null);
  const [status, setStatus] = useState<ScreenStatus>();
  const last = useRef<string>("");

  useEffect(() => {
    setId(localStorage.getItem(key)); // eslint-disable-line react-hooks/set-state-in-effect -- read once from this device
  }, [key]);

  useEffect(() => {
    if (!id) return;
    let stop = false;
    const tick = () => api<ScreenStatus>(`/businesses/${businessId}/pos/displays/${id}`).then(
      (s) => !stop && setStatus(s),
      () => { if (!stop) { localStorage.removeItem(key); setId(null); setStatus(undefined); } },
    );
    tick();
    const t = setInterval(tick, 1000);
    return () => { stop = true; clearInterval(t); };
  }, [businessId, id, key]);

  const start = useCallback(async () => {
    const s = await api<ScreenStatus>(`/businesses/${businessId}/pos/displays`, { method: "POST" });
    localStorage.setItem(key, s.id);
    setId(s.id);
    setStatus(s);
  }, [businessId, key]);

  const forget = useCallback(async () => {
    if (id) await api(`/businesses/${businessId}/pos/displays/${id}`, { method: "DELETE" }).catch(() => {});
    localStorage.removeItem(key);
    setId(null);
    setStatus(undefined);
  }, [businessId, id, key]);

  /** Shows something on the customer screen (skipped if it's the same as last time). */
  const show = useCallback((state: ScreenState) => {
    if (!id) return;
    const body = JSON.stringify(state);
    if (body === last.current) return;
    last.current = body;
    api(`/businesses/${businessId}/pos/displays/${id}/state`, { method: "PUT", body }).catch(() => {});
  }, [businessId, id]);

  return { status, paired: !!status?.paired, start, forget, show };
}
