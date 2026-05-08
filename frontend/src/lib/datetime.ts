/**
 * Server often sends UTC datetimes without a "Z" suffix; `new Date()` then treats them as local and shifts the clock.
 * We normalize naive ISO strings to UTC, then format in a chosen IANA timezone.
 */

const KYRGYZSTAN_TZ = "Asia/Bishkek";

function envTimeZone(): string | null {
  const raw = process.env.NEXT_PUBLIC_CHAT_TIMEZONE?.trim();
  if (!raw || raw === "local" || raw === "browser") return null;
  return raw;
}

/** Browser TZ, or null if unavailable (SSR). */
function browserTimeZone(): string | null {
  if (typeof Intl === "undefined" || typeof window === "undefined") return null;
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone ?? null;
  } catch {
    return null;
  }
}

/**
 * IANA zone for display. Order: `NEXT_PUBLIC_CHAT_TIMEZONE` (if set and not "local") → browser → Kyrgyzstan.
 */
export function getChatDisplayTimeZone(): string {
  const fromEnv = envTimeZone();
  if (fromEnv) return fromEnv;
  return browserTimeZone() ?? KYRGYZSTAN_TZ;
}

export function parseServerDateTime(iso: string | null | undefined): Date {
  if (iso == null || iso === "") return new Date(NaN);
  let t = String(iso).trim();
  if (t.includes(" ") && !t.includes("T")) t = t.replace(" ", "T");
  const hasZone = /Z$/i.test(t) || /[+-]\d{2}:?\d{2}$/.test(t);
  if (!hasZone && /^\d{4}-\d{2}-\d{2}T\d{2}/.test(t)) {
    return new Date(`${t}Z`);
  }
  return new Date(t);
}

function calendarKeyInZone(d: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(d);
}

export function isSameCalendarDayInZone(a: Date, b: Date, timeZone: string): boolean {
  return calendarKeyInZone(a, timeZone) === calendarKeyInZone(b, timeZone);
}

const timeOpts: Intl.DateTimeFormatOptions = { hour: "2-digit", minute: "2-digit", hour12: false };

export function formatChatTime(iso: string, locale = "en-US"): string {
  const d = parseServerDateTime(iso);
  if (Number.isNaN(d.getTime())) return "";
  const tz = getChatDisplayTimeZone();
  return new Intl.DateTimeFormat(locale, { ...timeOpts, timeZone: tz }).format(d);
}

/** Time if same calendar day as "now" in display zone, otherwise short date. */
export function formatChatListPreviewTime(iso: string, locale = "en-US"): string {
  const d = parseServerDateTime(iso);
  if (Number.isNaN(d.getTime())) return "";
  const tz = getChatDisplayTimeZone();
  const now = new Date();
  if (isSameCalendarDayInZone(d, now, tz)) {
    return new Intl.DateTimeFormat(locale, { ...timeOpts, timeZone: tz }).format(d);
  }
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: tz }).format(d);
}

export function formatLastSeen(iso: string, locale = "en-US"): string {
  const d = parseServerDateTime(iso);
  if (Number.isNaN(d.getTime())) return "";
  const tz = getChatDisplayTimeZone();
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: tz }).format(d);
}
