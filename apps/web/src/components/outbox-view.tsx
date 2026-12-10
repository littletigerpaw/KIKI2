"use client";

import { useCallback, useEffect, useState } from "react";
import { Button, ErrorNote, Loading } from "@/components/ui";
import { API_URL } from "@/lib/config";
import { confirmAction } from "@/lib/dialog";

interface OutboxEmail {
  id: string;
  sent_at: string;
  to: string[];
  subject: string;
  html: string;
  kind: string;
  business: string;
}

const KIND: Record<string, string> = {
  order_confirmation: "Order confirmation",
  new_order: "New order alert",
  order_fulfilled: "Shipped",
  order_cancelled: "Cancelled",
};

export function OutboxView() {
  const [emails, setEmails] = useState<OutboxEmail[]>();
  const [error, setError] = useState<string>();
  const [openId, setOpenId] = useState<string>();

  const load = useCallback(() => {
    fetch(`${API_URL}/dev/outbox`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`The API answered ${r.status}`))))
      .then((list: OutboxEmail[]) => {
        setEmails(list);
        setError(undefined);
      })
      .catch((e: Error) => setError(`Can't load the test inbox: ${e.message}`));
  }, []);

  useEffect(() => {
    load();
    const timer = setInterval(load, 5000); // new emails show up without reloading
    return () => clearInterval(timer);
  }, [load]);

  async function clear() {
    if (!(await confirmAction("Delete every email in the test inbox?"))) return;
    await fetch(`${API_URL}/dev/outbox`, { method: "DELETE" });
    setOpenId(undefined);
    load();
  }

  const open = emails?.find((e) => e.id === openId) ?? emails?.[0];

  return (
    <main className="mx-auto flex h-screen max-w-6xl flex-col px-6 py-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Test inbox</h1>
          <p className="text-sm text-slate-500">
            Emails KIKI would send. Nothing here reaches anyone until a real email service is connected.
          </p>
        </div>
        {emails && emails.length > 0 && (
          <Button variant="secondary" onClick={clear}>
            Empty inbox
          </Button>
        )}
      </div>
      {error && (
        <div className="mt-6">
          <ErrorNote>{error}</ErrorNote>
        </div>
      )}
      {!emails ? (
        !error && <Loading />
      ) : emails.length === 0 ? (
        <p className="mt-16 text-center text-slate-500">No emails yet. Place an order on a store to see some.</p>
      ) : (
        <div className="mt-6 grid min-h-0 flex-1 gap-4 md:grid-cols-[320px_1fr]">
          <ul className="divide-y divide-slate-100 overflow-y-auto rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
            {emails.map((e) => (
              <li key={e.id}>
                <button
                  onClick={() => setOpenId(e.id)}
                  className={`block w-full px-4 py-3 text-left ${open?.id === e.id ? "bg-indigo-50" : "hover:bg-slate-50"}`}
                >
                  <span className="flex justify-between gap-2 text-xs text-slate-500">
                    <span>{KIND[e.kind] ?? e.kind}</span>
                    <span>{new Date(e.sent_at).toLocaleTimeString(undefined, { timeStyle: "short" })}</span>
                  </span>
                  <span className="mt-1 block truncate text-sm font-medium text-slate-900">{e.subject}</span>
                  <span className="block truncate text-xs text-slate-500">To {e.to.join(", ")}</span>
                </button>
              </li>
            ))}
          </ul>
          {open && (
            <section className="flex min-h-0 flex-col overflow-hidden rounded-xl bg-white shadow-sm ring-1 ring-slate-200">
              <div className="border-b border-slate-100 px-5 py-3 text-sm">
                <p className="font-semibold text-slate-900">{open.subject}</p>
                <p className="text-slate-500">
                  From {open.business} · To {open.to.join(", ")}
                </p>
              </div>
              {/* Sandboxed: the email can't run scripts or reach this page. */}
              <iframe title={open.subject} srcDoc={open.html} sandbox="" className="min-h-96 w-full flex-1" />
            </section>
          )}
        </div>
      )}
    </main>
  );
}
