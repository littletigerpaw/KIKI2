"use client";

import { Button, Card, ErrorNote } from "@/components/ui";
import { money } from "@/lib/money";
import { useApi } from "@/lib/use-api";

interface Row {
  user_id: string; name: string; appointments: number; classes: number; attendees: number; no_shows: number;
  service_cents: number; tips_cents: number; in_store_cents: number; hours: number;
  pay_rate_cents: number | null; commission_percent: number | null; wages_cents: number; commission_cents: number; total_pay_cents: number;
}

/** Reports › Team: what each person did and earned in the period, for payroll. */
export function TeamReport({ businessId, start, end }: { businessId: string; start: string; end: string }) {
  const { data, error } = useApi<{ rows: Row[] }>(`/businesses/${businessId}/reports/team?start=${start}&end=${end}`);
  if (error) return <ErrorNote>{error}</ErrorNote>;
  const rows = data?.rows ?? [];
  const sum = (k: keyof Row) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);

  return (
    <Card title="Team" description="Each person's work and pay for the period: hourly wages (time clock × pay rate), commission on their services, and tips. Set pay rates and commission under Team on the home page."
      action={rows.length > 0 && <Button variant="secondary" onClick={() => download(rows, start, end)}>Download CSV</Button>}>
      {!data ? <div className="h-32 animate-pulse rounded-lg bg-slate-100" /> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                <th className="py-2 font-medium">Team member</th>
                <th className="py-2 text-right font-medium">Appointments</th>
                <th className="py-2 text-right font-medium">Classes</th>
                <th className="py-2 text-right font-medium">No-shows</th>
                <th className="py-2 text-right font-medium">Service sales</th>
                <th className="py-2 text-right font-medium">In store</th>
                <th className="py-2 text-right font-medium">Tips</th>
                <th className="py-2 text-right font-medium">Hours</th>
                <th className="py-2 text-right font-medium">Wages</th>
                <th className="py-2 text-right font-medium">Commission</th>
                <th className="py-2 text-right font-semibold text-slate-700">Total pay</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {rows.map((r) => (
                <tr key={r.user_id}>
                  <td className="py-2.5 font-medium text-slate-900">{r.name}</td>
                  <td className="py-2.5 text-right">{r.appointments}</td>
                  <td className="py-2.5 text-right">{r.classes}{r.attendees ? <span className="text-xs text-slate-400"> ({r.attendees})</span> : null}</td>
                  <td className={`py-2.5 text-right ${r.no_shows ? "text-rose-700" : ""}`}>{r.no_shows}</td>
                  <td className="py-2.5 text-right">{money(r.service_cents)}</td>
                  <td className="py-2.5 text-right">{money(r.in_store_cents)}</td>
                  <td className="py-2.5 text-right">{money(r.tips_cents)}</td>
                  <td className="py-2.5 text-right">{r.hours.toFixed(1)}</td>
                  <td className="py-2.5 text-right">{r.pay_rate_cents ? money(r.wages_cents) : <span className="text-slate-400">no rate</span>}</td>
                  <td className="py-2.5 text-right">{r.commission_percent != null ? <>{money(r.commission_cents)} <span className="text-xs text-slate-400">({r.commission_percent}%)</span></> : <span className="text-slate-400">—</span>}</td>
                  <td className="py-2.5 text-right font-semibold text-slate-900">{money(r.total_pay_cents)}</td>
                </tr>
              ))}
            </tbody>
            {rows.length > 1 && (
              <tfoot className="border-t-2 border-slate-200 font-semibold tabular-nums text-slate-900">
                <tr>
                  <td className="py-2.5">Everyone</td>
                  <td className="py-2.5 text-right">{sum("appointments")}</td>
                  <td className="py-2.5 text-right">{sum("classes")}</td>
                  <td className="py-2.5 text-right">{sum("no_shows")}</td>
                  <td className="py-2.5 text-right">{money(sum("service_cents"))}</td>
                  <td className="py-2.5 text-right">{money(sum("in_store_cents"))}</td>
                  <td className="py-2.5 text-right">{money(sum("tips_cents"))}</td>
                  <td className="py-2.5 text-right">{sum("hours").toFixed(1)}</td>
                  <td className="py-2.5 text-right">{money(sum("wages_cents"))}</td>
                  <td className="py-2.5 text-right">{money(sum("commission_cents"))}</td>
                  <td className="py-2.5 text-right">{money(sum("total_pay_cents"))}</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}
    </Card>
  );
}

function download(rows: Row[], start: string, end: string) {
  const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`;
  const d = (c: number) => (c / 100).toFixed(2);
  const lines = [
    ["Team member", "Appointments", "Classes", "Class attendees", "No-shows", "Service sales", "In-store sales", "Tips", "Hours", "Hourly rate", "Wages", "Commission %", "Commission", "Total pay"],
    ...rows.map((r) => [r.name, r.appointments, r.classes, r.attendees, r.no_shows, d(r.service_cents), d(r.in_store_cents), d(r.tips_cents), r.hours,
      r.pay_rate_cents ? d(r.pay_rate_cents) : "", d(r.wages_cents), r.commission_percent ?? "", d(r.commission_cents), d(r.total_pay_cents)]),
  ];
  const blob = new Blob([lines.map((l) => l.map(esc).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `team-${start}-to-${end}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}
