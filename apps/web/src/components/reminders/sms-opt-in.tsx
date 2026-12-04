/** The customer's consent to text reminders (US law requires asking first). Shown once a phone number is typed. */
export function SmsOptIn({ phone, checked, onChange }: { phone: string; checked: boolean; onChange: (v: boolean) => void }) {
  if (phone.replace(/\D/g, "").length < 7) return null;
  return (
    <label className="flex items-start gap-2 text-xs text-slate-600">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5" />
      <span>Text me a reminder before my visit. Msg &amp; data rates may apply; reply STOP to opt out.</span>
    </label>
  );
}
