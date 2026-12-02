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
}
