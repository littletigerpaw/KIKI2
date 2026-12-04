"use client";

import { useState } from "react";

const whole = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

/** A quick monthly payment estimate (principal and interest only). */
export function Mortgage({ priceCents }: { priceCents: number }) {
  const price = priceCents / 100;
  const [down, setDown] = useState(20);
  const [rate, setRate] = useState(6.5);
  const [years, setYears] = useState(30);
  const loan = price * (1 - down / 100);
  const r = rate / 100 / 12;
  const n = years * 12;
  const monthly = r === 0 ? loan / n : (loan * r) / (1 - (1 + r) ** -n);
  const field = "mt-1 w-full rounded-md border-0 px-2 py-1.5 text-sm ring-1 ring-slate-300";
  return (
    <section className="rounded-2xl bg-slate-50 p-5">
      <h2 className="font-semibold text-slate-900">Estimate your payment</h2>
      <p className="mt-2 text-3xl font-bold text-slate-900">{whole.format(Number.isFinite(monthly) ? monthly : 0)}<span className="text-base font-normal text-slate-500">/mo</span></p>
      <div className="mt-4 grid grid-cols-3 gap-3 text-xs text-slate-600">
        <label>Down payment %<input type="number" min={0} max={100} value={down} onChange={(e) => setDown(Number(e.target.value))} className={field} /></label>
        <label>Interest %<input type="number" min={0} max={20} step={0.125} value={rate} onChange={(e) => setRate(Number(e.target.value))} className={field} /></label>
        <label>Years
          <select value={years} onChange={(e) => setYears(Number(e.target.value))} className={field}>
            {[15, 20, 30].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
      </div>
      <p className="mt-3 text-xs text-slate-400">Principal and interest on {whole.format(loan)}; taxes, insurance and fees are extra. An estimate only.</p>
    </section>
  );
}
