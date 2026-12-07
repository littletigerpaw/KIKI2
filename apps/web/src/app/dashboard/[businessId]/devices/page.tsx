"use client";

import Link from "next/link";
import { useBusiness } from "@/components/business-context";
import { ReaderSetup } from "@/components/pos/pos-screen";
import { Card } from "@/components/ui";

export default function DevicesPage() {
  const { business } = useBusiness();
  if (!business.in_store) {
    return <Card title="Card readers & screens"><p className="text-sm text-slate-600">Selling in store is included with the Pro and Premium plans. <Link href={`/dashboard/${business.id}/billing`} className="font-medium text-indigo-600">See plans</Link></p></Card>;
  }
  return (
    <div className="space-y-6">
      <ReaderSetup businessId={business.id} />
      <Card title="Customer screens" description="A second tablet or phone facing the customer: it shows their items, lets them pick a tip and sign.">
        <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>In KIKI Register, tap <span className="font-medium">🖥 Customer screen</span> → <span className="font-medium">Pair a customer screen</span>.</li>
          <li>On the customer&apos;s device, open <span className="font-mono">{business.domains.find((d) => d.is_primary)?.hostname ?? "your store"}/display</span> and type the code.</li>
          <li>Turn tips and signatures on or off right there in the Register.</li>
        </ol>
      </Card>
      <Card title="Barcode scanners">
        <p className="text-sm text-slate-600">Any USB or Bluetooth barcode scanner works: pair it with the tablet like a keyboard, then scan anywhere in KIKI Register. Or use the 📷 Camera button. Add barcodes to your products to scan them.</p>
      </Card>
    </div>
  );
}
