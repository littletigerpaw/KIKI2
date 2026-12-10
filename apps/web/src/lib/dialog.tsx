"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";

/**
 * KIKI's own "Are you sure?" and question boxes, instead of the browser's confirm() and prompt().
 * Those don't work everywhere (in-app browsers like Instagram's, embedded browsers, some privacy
 * settings), and when they fail the button silently does nothing.
 *
 *   if (await confirmAction("Delete this?")) ...
 *   const name = await ask("Section name", { value: "Mains" });  // null when cancelled
 *
 * <DialogHost /> (in the root layout) shows them.
 */

interface Open {
  kind: "confirm" | "ask";
  message: string;
  value?: string;
  placeholder?: string;
  okLabel?: string;
  danger?: boolean;
  resolve: (answer: boolean | string | null) => void;
}

let current: Open | null = null;
const listeners = new Set<() => void>();
const queue: Open[] = [];

function emit() {
  listeners.forEach((l) => l());
}

function show(d: Open) {
  if (current) queue.push(d);
  else current = d;
  emit();
}

function close(answer: boolean | string | null) {
  const d = current;
  current = queue.shift() ?? null;
  emit();
  d?.resolve(answer);
}

export function confirmAction(message: string, options: { okLabel?: string; danger?: boolean } = {}): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  return new Promise((resolve) => show({ kind: "confirm", message, ...options, resolve: (a) => resolve(a === true) }));
}

export function ask(message: string, options: { value?: string; placeholder?: string; okLabel?: string } = {}): Promise<string | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => show({ kind: "ask", message, ...options, resolve: (a) => resolve(typeof a === "string" ? a : null) }));
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function DialogHost() {
  const d = useSyncExternalStore(subscribe, () => current, () => null);
  if (!d) return null;
  return <Dialog key={`${d.kind}:${d.message}`} d={d} />;
}

function Dialog({ d }: { d: Open }) {
  const [value, setValue] = useState(d.value ?? "");
  const input = useRef<HTMLInputElement>(null);
  const ok = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    (d.kind === "ask" ? input.current : ok.current)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close(d.kind === "ask" ? null : false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [d.kind]);

  function submit(e: FormEvent) {
    e.preventDefault();
    close(d.kind === "ask" ? value : true);
  }

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 p-4" role="presentation"
      onMouseDown={(e) => { if (e.target === e.currentTarget) close(d.kind === "ask" ? null : false); }}>
      <form onSubmit={submit} role="dialog" aria-modal="true" aria-label={d.kind === "ask" ? "Question" : "Please confirm"}
        className="w-full max-w-md rounded-2xl bg-white p-5 shadow-xl ring-1 ring-slate-200">
        <p className="text-sm whitespace-pre-wrap text-slate-800">{d.message}</p>
        {d.kind === "ask" && (
          <input ref={input} value={value} onChange={(e) => setValue(e.target.value)} placeholder={d.placeholder} aria-label="Your answer"
            className="mt-3 block w-full rounded-lg border-0 px-3 py-2 text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-600 focus:outline-none" />
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={() => close(d.kind === "ask" ? null : false)}
            className="rounded-lg px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100">Cancel</button>
          <button ref={ok} type="submit"
            className={`rounded-lg px-4 py-2 text-sm font-semibold text-white ${d.danger ? "bg-rose-600 hover:bg-rose-500" : "bg-indigo-600 hover:bg-indigo-500"}`}>
            {d.okLabel ?? "OK"}
          </button>
        </div>
      </form>
    </div>
  );
}
