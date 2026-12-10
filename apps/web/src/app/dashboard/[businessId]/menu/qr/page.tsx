"use client";

import QRCode from "qrcode";
import { useEffect, useState } from "react";
import { useBusiness } from "@/components/business-context";
import { Button, ErrorNote, Loading } from "@/components/ui";
import { siteUrl } from "@/lib/industries";
import { useApi } from "@/lib/use-api";

/** A printable sheet: one QR code per table, opening the menu for that table. */
export default function TableQrPage() {
  const { business } = useBusiness();
  const { data, error } = useApi<{ on: boolean; tables: string[] }>(`/businesses/${business.id}/table-ordering`);
  const primary = business.domains.find((d) => d.is_primary);
  const base = primary ? siteUrl(primary.hostname) : "";
  const [codes, setCodes] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!data || !base) return;
    let stale = false;
    Promise.all(data.tables.map(async (t) => [t, await QRCode.toDataURL(`${base}/menu?table=${encodeURIComponent(t)}`, { margin: 1, width: 360 })] as const))
      .then((pairs) => { if (!stale) setCodes(Object.fromEntries(pairs)); });
    return () => { stale = true; };
  }, [data, base]);

  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  if (!data.on || data.tables.length === 0) return <p className="text-sm text-slate-500">Turn on ordering at the table and add your tables first (Menu).</p>;
  return (
    <div>
      <div className="mb-6 flex items-center justify-between print:hidden">
        <p className="text-sm text-slate-600">Print this page and put each code on its table (cut along the lines).</p>
        <Button onClick={() => window.print()}>Print</Button>
      </div>
      <div className="grid grid-cols-2 gap-0 sm:grid-cols-3 print:grid-cols-3">
        {data.tables.map((t) => (
          <div key={t} className="flex break-inside-avoid flex-col items-center border border-dashed border-slate-300 p-6 text-center">
            <p className="text-sm font-semibold text-slate-500">{business.name}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {codes[t] ? <img src={codes[t]} alt={`QR code for table ${t}`} className="mt-3 size-40" /> : <div className="mt-3 size-40 animate-pulse bg-slate-100" />}
            <p className="mt-3 text-2xl font-bold text-slate-900">Table {t}</p>
            <p className="text-xs text-slate-500">Scan to order and pay</p>
          </div>
        ))}
      </div>
    </div>
  );
}
