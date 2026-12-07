/** Customer-facing Asia/Jerusalem datetime: ``05.12.2026 | 01:57``. */

const LRI = "\u2066";
const PDI = "\u2069";

export function stripBidiMarks(value: string): string {
  return value.replace(/[\u2066\u2069]/g, "").trim();
}

function stripBidi(value: string): string {
  return stripBidiMarks(value);
}

function looksFormatted(value: string): boolean {
  return /^\d{2}\.\d{2}\.\d{4}(?:\s*\|\s*\d{2}:\d{2})?$/.test(value);
}

/**
 * Format an ISO / display timestamp for public certificates.
 * Never returns a raw ISO string to the customer.
 */
export function formatDatetimeHeIl(value?: string | null): string | null {
  const raw = stripBidi(String(value || ""));
  if (!raw) return null;
  if (looksFormatted(raw)) return raw;

  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;

  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Jerusalem",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(parsed);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value || "";

  const day = get("day");
  const month = get("month");
  const year = get("year");
  const hour = get("hour");
  const minute = get("minute");
  if (!day || !month || !year) return null;
  return `${day}.${month}.${year} | ${hour}:${minute}`;
}

/** Same as {@link formatDatetimeHeIl} with optional LTR isolation marks for RTL layout. */
export function formatDatetimeHeIlLtr(value?: string | null): string | null {
  const formatted = formatDatetimeHeIl(value);
  if (!formatted) return null;
  return `${LRI}${formatted}${PDI}`;
}
