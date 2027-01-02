/**
 * Unity's locked canonical timezone: India / Nagpur (Asia/Kolkata, IST, UTC+5:30).
 * Keeps dailyHistory YYYY-MM-DD keys, upcomingEvents comparisons, greetings,
 * and scheduled notifications anchored to IST with zero UTC midnight drift.
 */
export const UNITY_TIMEZONE = "Asia/Kolkata";

const IST_DATE_KEY_FMT = new Intl.DateTimeFormat("en-CA", {
  timeZone: UNITY_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const IST_PARTS_FMT = new Intl.DateTimeFormat("en-IN", {
  timeZone: UNITY_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const IST_FRIENDLY_DATE_FMT = new Intl.DateTimeFormat("en-IN", {
  timeZone: UNITY_TIMEZONE,
  weekday: "long",
  day: "numeric",
  month: "short",
  year: "numeric",
});

/**
 * Formats any Date as YYYY-MM-DD strictly in Asia/Kolkata (IST).
 */
export function formatIstDateKey(date: Date = new Date()): string {
  const parts = IST_DATE_KEY_FMT.formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value ?? "1970";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

/**
 * Returns the current clock time and dateKey strictly in Asia/Kolkata (IST).
 */
export function getIstClockParts(date: Date = new Date()): {
  dateKey: string;
  hour: number;
  minute: number;
  second: number;
  minutesOfDay: number;
} {
  const parts = IST_PARTS_FMT.formatToParts(date);
  const get = (type: string) =>
    Number(parts.find((p) => p.type === type)?.value ?? 0);
  const rawHour = get("hour");
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = get("minute");
  const second = get("second");
  return {
    dateKey: formatIstDateKey(date),
    hour,
    minute,
    second,
    minutesOfDay: hour * 60 + minute,
  };
}

/**
 * Shifts a YYYY-MM-DD dateKey by `offsetDays` anchored safely to IST noon (+05:30).
 */
export function shiftIstDateKey(dateKey: string, offsetDays: number): string {
  const base = new Date(`${dateKey}T12:00:00+05:30`);
  if (Number.isNaN(base.getTime())) return formatIstDateKey();
  base.setUTCDate(base.getUTCDate() + offsetDays);
  return formatIstDateKey(base);
}

/**
 * Builds the exact Date instant for a given IST YYYY-MM-DD dateKey and HH:mm time.
 */
export function buildIstDate(dateKey: string, hhmm: string): Date | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) return null;
  const hh = String(Math.max(0, Math.min(23, Number(match[1])))).padStart(2, "0");
  const mm = String(Math.max(0, Math.min(59, Number(match[2])))).padStart(2, "0");
  const d = new Date(`${dateKey}T${hh}:${mm}:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Formats a YYYY-MM-DD dateKey cleanly in Indian English / IST.
 */
export function formatIstDateFriendly(dateKey: string): string {
  const d = new Date(`${dateKey}T12:00:00+05:30`);
  if (Number.isNaN(d.getTime())) return dateKey;
  return IST_FRIENDLY_DATE_FMT.format(d);
}

/**
 * Formats a Date instant strictly in Asia/Kolkata (IST) in 12h or 24h format.
 */
export function formatIstTime(date: Date = new Date(), hour12 = true): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: UNITY_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12,
  }).format(date);
}
