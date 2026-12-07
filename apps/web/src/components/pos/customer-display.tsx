"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { SignaturePad } from "@/components/waivers/signature-pad";
import { money } from "@/lib/money";
import { shopApi } from "@/lib/shop-api";

interface State {
  phase: "idle" | "cart" | "tip" | "reader" | "phone" | "cash" | "sign" | "done";
  lines?: { name: string; quantity: number; line_total_cents: number }[];
  total_cents?: number; due_cents?: number; tip_base_cents?: number; tip_options?: number[];
  pay_url?: string | null; change_cents?: number; message?: string | null;
}
interface Screen { business_name: string; state: State; tip_cents: number | null; signed: boolean }

/** The screen facing the customer: their items, choosing a tip, how to pay, signing, thank you. */
export function CustomerDisplay({ host }: { host: string }) {
  const storageKey = `kiki-display:${host}`;
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [screen, setScreen] = useState<Screen>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    setToken(localStorage.getItem(storageKey)); // eslint-disable-line react-hooks/set-state-in-effect -- read once from this device
  }, [storageKey]);

  useEffect(() => {
    if (!token) return;
    let stop = false;
    const tick = () => shopApi<Screen>(host, `/displays/${encodeURIComponent(token)}`).then(
      (s) => { if (!stop) { setScreen(s); setError(undefined); } },
      (e: Error) => { if (!stop && /paired/.test(e.message)) { localStorage.removeItem(storageKey); setToken(null); } else if (!stop) setError(e.message); },
    );
    tick();
    const t = setInterval(tick, 1000);
    return () => { stop = true; clearInterval(t); };
  }, [host, token, storageKey]);

  if (token === undefined) return null;
  if (!token) return <PairPad host={host} onPaired={(t) => { localStorage.setItem(storageKey, t); setToken(t); }} />;
  if (!screen) return <Full><p className="text-slate-400">Connecting…</p></Full>;
  const s = screen.state;
  const send = async (path: string, body: object) => {
    try {
      setScreen(await shopApi<Screen>(host, `/displays/${encodeURIComponent(token)}/${path}`, { method: "POST", body: JSON.stringify(body) }));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  return (
    <Full>
      <p className="absolute top-6 left-8 text-lg font-semibold text-slate-500">{screen.business_name}</p>
      {s.phase === "idle" && <p className="text-5xl font-bold text-slate-900">Welcome!</p>}
      {s.phase === "cart" && <Cart s={s} />}
      {s.phase === "tip" && <Tip s={s} onTip={(cents) => send("tip", { tip_cents: cents })} />}
      {s.phase === "reader" && <Big icon="💳" title="Tap, insert or swipe your card" amount={s.due_cents} note="on the card reader" />}
      {s.phase === "phone" && <PhonePay s={s} />}
      {s.phase === "cash" && <Big icon="💵" title="Paying with cash" amount={s.due_cents} note={s.change_cents ? `Your change: ${money(s.change_cents)}` : undefined} />}
      {s.phase === "sign" && <Sign onSign={(png) => send("signature", { signature_png: png })} amount={s.due_cents} />}
      {s.phase === "done" && <Big icon="🙏" title="Thank you!" note={s.change_cents ? `Your change: ${money(s.change_cents)}` : "Have a great day"} />}
      {s.message && s.phase !== "done" && <p className="mt-6 text-lg text-slate-500">{s.message}</p>}
      {error && <p className="absolute bottom-6 text-sm text-red-600">{error}</p>}
    </Full>
  );
}

function Full({ children }: { children: React.ReactNode }) {
  return <div className="relative flex min-h-screen flex-col items-center justify-center bg-white p-8 text-center select-none">{children}</div>;
}

function Big({ icon, title, amount, note }: { icon: string; title: string; amount?: number; note?: string }) {
  return (
    <>
      <p className="text-7xl">{icon}</p>
      <p className="mt-6 text-4xl font-bold text-slate-900">{title}</p>
      {amount !== undefined && <p className="mt-4 text-6xl font-bold text-slate-900">{money(amount)}</p>}
      {note && <p className="mt-4 text-2xl text-slate-500">{note}</p>}
    </>
  );
}

function Cart({ s }: { s: State }) {
  return (
    <div className="w-full max-w-xl">
      <ul className="divide-y divide-slate-100 text-left text-2xl">
        {(s.lines ?? []).map((l, i) => (
          <li key={i} className="flex justify-between py-3"><span>{l.name}{l.quantity > 1 ? ` × ${l.quantity}` : ""}</span><span className="font-medium">{money(l.line_total_cents)}</span></li>
        ))}
      </ul>
      <p className="mt-6 flex justify-between border-t-2 border-slate-900 pt-4 text-4xl font-bold"><span>Total</span><span>{money(s.due_cents ?? s.total_cents ?? 0)}</span></p>
    </div>
  );
}

function Tip({ s, onTip }: { s: State; onTip: (cents: number) => void }) {
  const base = s.tip_base_cents ?? 0;
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState("");
  return (
    <div className="w-full max-w-2xl">
      <p className="text-4xl font-bold text-slate-900">Add a tip?</p>
      <p className="mt-2 text-2xl text-slate-500">Total {money(base)}</p>
      {custom ? (
        <div className="mx-auto mt-8 max-w-sm space-y-4">
          <input inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="$0.00" aria-label="Tip amount" className="w-full rounded-2xl px-6 py-5 text-center text-4xl ring-2 ring-slate-300" />
          <button onClick={() => onTip(Math.round(Number(amount.replace(/[^0-9.]/g, "")) * 100) || 0)} className="w-full rounded-2xl bg-slate-900 py-5 text-2xl font-semibold text-white">Add tip</button>
          <button onClick={() => setCustom(false)} className="text-lg text-slate-500">Back</button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-3 gap-4">
          {(s.tip_options ?? [15, 20, 25]).map((p) => (
            <button key={p} onClick={() => onTip(Math.round((base * p) / 100))} className="rounded-2xl bg-slate-900 py-8 text-white active:scale-95">
              <span className="block text-4xl font-bold">{p}%</span><span className="block text-xl opacity-80">{money(Math.round((base * p) / 100))}</span>
            </button>
          ))}
          <button onClick={() => setCustom(true)} className="rounded-2xl py-6 text-2xl font-semibold ring-2 ring-slate-300 active:scale-95">Custom</button>
          <button onClick={() => onTip(0)} className="col-span-2 rounded-2xl py-6 text-2xl font-semibold ring-2 ring-slate-300 active:scale-95">No tip</button>
        </div>
      )}
    </div>
  );
}

function PhonePay({ s }: { s: State }) {
  const [qr, setQr] = useState<string>();
  useEffect(() => {
    if (s.pay_url) QRCode.toDataURL(s.pay_url, { width: 360, margin: 1 }).then(setQr, () => {});
  }, [s.pay_url]);
  return (
    <>
      <p className="text-4xl font-bold text-slate-900">Scan to pay {money(s.due_cents ?? 0)}</p>
      {/* eslint-disable-next-line @next/next/no-img-element -- generated QR code */}
      {qr && <img src={qr} alt="QR code to pay" className="mt-6 size-80" />}
      <p className="mt-4 text-2xl text-slate-500">Apple Pay, Google Pay or card, on your phone</p>
    </>
  );
}

function Sign({ onSign, amount }: { onSign: (png: string) => void; amount?: number }) {
  const [png, setPng] = useState("");
  return (
    <div className="w-full max-w-2xl">
      <p className="text-4xl font-bold text-slate-900">Please sign</p>
      {amount !== undefined && <p className="mt-2 text-2xl text-slate-500">{money(amount)}</p>}
      <div className="mt-6"><SignaturePad onChange={setPng} /></div>
      <button disabled={!png} onClick={() => onSign(png)} className="mt-6 w-full rounded-2xl bg-slate-900 py-5 text-2xl font-semibold text-white disabled:opacity-30">Done</button>
    </div>
  );
}

function PairPad({ host, onPaired }: { host: string; onPaired: (token: string) => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string>();
  async function press(d: string) {
    const next = (code + d).slice(0, 6);
    setCode(next);
    setError(undefined);
    if (next.length === 6) {
      try {
        onPaired((await shopApi<{ token: string }>(host, "/displays/pair", { method: "POST", body: JSON.stringify({ code: next }) })).token);
      } catch (e) {
        setError((e as Error).message);
        setCode("");
      }
    }
  }
  return (
    <Full>
      <p className="text-3xl font-bold text-slate-900">Customer screen</p>
      <p className="mt-2 text-lg text-slate-500">Enter the code shown on the Register</p>
      <p className="mt-6 h-16 font-mono text-5xl tracking-[0.4em] text-slate-900">{code.padEnd(6, "·")}</p>
      <div className="mt-6 grid w-72 grid-cols-3 gap-3">
        {["1", "2", "3", "4", "5", "6", "7", "8", "9", "", "0", "⌫"].map((k) => k === "" ? <span key="x" /> : (
          <button key={k} onClick={() => (k === "⌫" ? setCode(code.slice(0, -1)) : press(k))} className="rounded-2xl bg-slate-100 py-5 text-3xl font-semibold active:bg-slate-200">{k}</button>
        ))}
      </div>
      {error && <p className="mt-4 text-red-600">{error}</p>}
    </Full>
  );
}
