// GENERATED from backend/src by `npm run contracts:sync` in mobile/. Do not edit here.

/**
 * Clock times in a named time zone, using only what Node and browsers already contain.
 * A clock time is written as "2027-01-12T09:00"; a moment is a Date.
 */

const CLOCK_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
/** Names only. "+01:00" would ignore clock changes. */
const ZONE_NAME = /^[A-Za-z][A-Za-z0-9_+-]*(\/[A-Za-z0-9_+-]+)*$/;
const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

const formats = new Map<string, Intl.DateTimeFormat>();

function formatFor(zone: string): Intl.DateTimeFormat {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
    formats.set(zone, format);
  }
  return format;
}

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || !ZONE_NAME.test(value)) return false;
  try {
    formatFor(value);
    return true;
  } catch {
    return false;
  }
}

/** What a clock in this zone shows at this moment. */
export function clockTime(zone: string, moment: Date): string {
  const parts: Partial<Record<Intl.DateTimeFormatPartTypes, string>> = {};
  for (const { type, value } of formatFor(zone).formatToParts(moment)) parts[type] = value;
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

/**
 * Every moment at which a clock in this zone shows this time, the earliest first. Usually one;
 * none if a clock change skips it, two if the clock goes back over it.
 */
export function momentsAt(zone: string, clock: string): Date[] {
  if (!CLOCK_TIME.test(clock)) return [];
  const asUtc = Date.parse(`${clock}Z`);
  if (Number.isNaN(asUtc)) return [];
  // Zones change at most once within two days, so these are the only offsets possible
  const offsets = [asUtc - DAY_MS, asUtc + DAY_MS].map(
    (moment) => Date.parse(`${clockTime(zone, new Date(moment))}Z`) - moment
  );
  return [...new Set(offsets)]
    .map((offset) => new Date(asUtc - offset))
    .filter((moment) => clockTime(zone, moment) === clock)
    .sort((a, b) => a.getTime() - b.getTime());
}

/** The first clock time after this one that exists, for suggesting one instead of a skipped time. */
export function nextClockTime(zone: string, clock: string): string | undefined {
  const start = Date.parse(`${clock}Z`);
  for (let minutes = 1; minutes <= DAY_MS / MINUTE_MS; minutes += 1) {
    const next = new Date(start + minutes * MINUTE_MS).toISOString().slice(0, 16);
    if (momentsAt(zone, next).length > 0) return next;
  }
  return undefined;
}
