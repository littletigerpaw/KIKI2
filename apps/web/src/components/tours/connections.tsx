"use client";

import { Card, ErrorNote, Loading } from "@/components/ui";
import { useApi } from "@/lib/use-api";

interface Connection {
  id: string;
  name: string;
  connected: boolean;
  note: string;
}

/** Operator platforms KIKI can book live with. */
export function Connections({ businessId }: { businessId: string }) {
  const { data, error } = useApi<Connection[]>(`/businesses/${businessId}/supplier-connections`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  if (!data) return <Loading />;
  return (
    <Card
      title="Live connections"
      description="Connect an operator platform to show its real times and seats on your site and book there automatically. KIKI uses each platform's official connection, never their website."
    >
      <ul className="divide-y divide-slate-100">
        {data.map((c) => (
          <li key={c.id} className="flex items-start justify-between gap-4 py-3">
            <span>
              <span className="font-medium text-slate-900">{c.name}</span>
              <span className="block text-sm text-slate-500">{c.note}</span>
            </span>
            <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium ${c.connected ? "bg-green-50 text-green-700" : "bg-slate-100 text-slate-500"}`}>
              {c.connected ? "Connected" : "Not connected"}
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-xs text-slate-500">
        Then, for each partner tour: Tours → edit → &ldquo;A partner operator runs it&rdquo; → choose the platform, enter the tour&apos;s product ID, and pick <strong>Live</strong>.
      </p>
    </Card>
  );
}
