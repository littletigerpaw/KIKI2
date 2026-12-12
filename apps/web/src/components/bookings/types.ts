export interface Hours {
  weekday: number; // 0 = Monday
  opens: string; // "09:00:00"
  closes: string;
}

export interface BookingSettings {
  timezone: string;
  slot_minutes: number;
  min_notice_minutes: number;
  max_days_ahead: number;
  hours: Hours[];
  closures: { day: string; reason: string | null }[];
}

export interface Service {
  id: string;
  name: string;
  description: string;
  duration_minutes: number;
  buffer_minutes: number;
  price_cents: number;
  capacity: number;
  staff_ids: string[] | null;
  active: boolean;
  class_times: ClassTime[];
  pay_mode: "visit" | "deposit" | "full";
  deposit_cents: number;
  add_ons: AddOn[];
  room_ids: string[] | null; // needs any one of these rooms
  staff_needed: number; // 2 = side by side (a couples treatment), for 2 people
  size_options: { size: string; price_cents: number; minutes: number | null }[]; // price (and length) by pet size
  at_customer: boolean; // done at the customer's address
  included_guests: number | null; // a party: guests included in the price
  extra_guest_cents: number;
  max_guests: number | null;
}

/** A treatment room, studio or bay. */
export interface Room {
  id: string;
  name: string;
  active: boolean;
  position: number;
  services: number;
}

/** An extra chosen when booking an appointment: adds to the price and (minutes) the length. */
export interface AddOn {
  name: string;
  price_cents: number;
  minutes: number;
}

/** A weekly time a class runs (weekday 0 = Monday, start "18:00"). */
export interface ClassTime {
  weekday: number;
  start: string;
  instructor_id: string | null;
}
