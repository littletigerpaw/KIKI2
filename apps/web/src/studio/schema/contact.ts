/**
 * Quick contact buttons: what each one opens (tel:, WhatsApp, sms:, mailto:, a page or website, the top of the
 * page), its usual words, and what's wrong with one (a number too short to dial, an address that isn't one).
 */
import type { DesignDocument } from "./schema";

export type ContactButton = NonNullable<DesignDocument["theme"]["contactButtons"]>["buttons"][number];

export const CONTACT_WORDS: Record<ContactButton["kind"], string> = {
  call: "Call us", whatsapp: "WhatsApp us", text: "Text us", email: "Email us", link: "Book now", top: "Back to top",
};

/** The digits to dial, with a leading + kept ("+1 (555) 123-4567" → "+15551234567"). */
export const dialable = (phone: string) => phone.trim().replace(/(?!^\+)[^\d]/g, "");

const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;

/** What the button opens, or nothing if its number or address isn't usable. */
export function contactHref(b: ContactButton, linkTo?: (href: string) => string): string | undefined {
  const v = b.value.trim();
  const digits = dialable(v).replace("+", "");
  switch (b.kind) {
    case "call": return digits.length >= 6 ? `tel:${dialable(v)}` : undefined;
    case "text": return digits.length >= 6 ? `sms:${dialable(v)}` : undefined;
    case "whatsapp": return digits.length >= 8 ? `https://wa.me/${digits}` : undefined; // WhatsApp wants the country code, no +
    case "email": return EMAIL.test(v) ? `mailto:${v}` : undefined;
    case "link": {
      if (!/^(https?:\/\/|#\/|\/)/i.test(v)) return undefined;
      return linkTo ? linkTo(v) : v;
    }
    case "top": return "#ks-top";
  }
}

/** Why a button won't work, for the site check. */
export function contactProblem(b: ContactButton): string | undefined {
  if (contactHref(b)) return undefined;
  const name = b.label || CONTACT_WORDS[b.kind];
  switch (b.kind) {
    case "call": case "text": return `The “${name}” button's phone number is too short to dial`;
    case "whatsapp": return `The “${name}” button needs a full number with the country code (like +1 555 123 4567)`;
    case "email": return `The “${name}” button's email address isn't complete`;
    default: return `The “${name}” button doesn't go anywhere: pick a page or paste a web address`;
  }
}
