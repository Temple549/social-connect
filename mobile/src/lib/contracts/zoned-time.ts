// GENERATED from frontend/lib by `npm run contracts:sync` in mobile/. Do not edit here.

import { clockTime, isTimeZone, momentsAt, nextClockTime } from './index';

/** The zone this device is set to. Only a proposal: times are shown in the workspace's zone. */
export function deviceZone(): string {
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return isTimeZone(zone) ? zone : 'UTC';
}

/** "America/Argentina/Buenos_Aires" becomes "Buenos Aires". */
export function zoneName(zone: string): string {
  return zone.slice(zone.lastIndexOf('/') + 1).replace(/_/g, ' ');
}

/** Every zone this browser knows, always including `current`. */
export function allZones(current: string): string[] {
  // Browsers from before 2022 cannot list them
  const known = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC'];
  return [...new Set([...known, current, deviceZone()])].sort();
}

const STYLES = {
  date: { year: 'numeric', month: 'short', day: 'numeric' },
  dateTime: { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
  shortDateTime: { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
  dayTime: { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' },
  time: { hour: 'numeric', minute: '2-digit' },
} as const satisfies Record<string, Intl.DateTimeFormatOptions>;
export type DateStyle = keyof typeof STYLES;

/** For example "Jan 12, 2027, 9:00 AM", in the given zone. */
export function formatInZone(zone: string, value: string | Date, style: DateStyle): string {
  return new Intl.DateTimeFormat('en-US', { ...STYLES[style], timeZone: zone })
    .format(new Date(value))
    .replace(/\u202f/g, ' ');
}

// --- Choosing a time -------------------------------------------------------------

/** What the date and time fields hold: "2027-01-12" and "09:00". */
export interface ClockFields {
  date: string;
  time: string;
}

export const fieldsAt = (zone: string, moment: string | Date): ClockFields => {
  const [date, time] = clockTime(zone, new Date(moment)).split('T');
  return { date, time };
};

const TEN_MINUTES = 10 * 60_000;

/** The next full hour, at least ten minutes ahead, so that there is time to press the button. */
export function suggestedFields(zone: string, now = new Date()): ClockFields {
  const soon = new Date(now.getTime() + TEN_MINUTES);
  const minutes = Number(clockTime(zone, soon).slice(-2));
  return fieldsAt(zone, new Date(soon.getTime() + ((60 - minutes) % 60) * 60_000));
}

export type ChosenTime =
  | { moment: Date; note?: string }
  /** Nothing can be scheduled for this; the reason is shown to the user. */
  | { problem: string };

/** False for unfinished fields, and for 30 February, which Date would turn into 2 March. */
function isRealClock(clock: string): boolean {
  const parsed = new Date(`${clock}Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(clock);
}

/** The moment the user means, or why there is none. */
export function chooseTime(zone: string, { date, time }: ClockFields, now = new Date()): ChosenTime {
  const clock = `${date}T${time.slice(0, 5)}`;
  if (!isRealClock(clock)) return { problem: 'Choose a date and a time.' };
  const [moment, second] = momentsAt(zone, clock);
  if (!moment) {
    const next = nextClockTime(zone, clock);
    const [possible] = next ? momentsAt(zone, next) : [];
    return {
      problem: `This time does not exist in ${zoneName(zone)}: the clocks go forward that day.${
        possible ? ` The next possible time is ${formatInZone(zone, possible, 'time')}.` : ''
      }`,
    };
  }
  if (moment <= now) return { problem: 'Choose a time in the future.' };
  return second
    ? { moment, note: `The clocks go back that day, so this time comes twice in ${zoneName(zone)}. The first one is used.` }
    : { moment };
}

// --- Months and days, as text: "2027-01" and "2027-01-12" --------------------------

const DAY_MS = 86_400_000;
const asUtc = (day: string) => Date.parse(`${day}T00:00Z`);
const asDay = (time: number) => new Date(time).toISOString().slice(0, 10);

export const dayIn = (zone: string, moment: string | Date) => clockTime(zone, new Date(moment)).slice(0, 10);

export function isMonth(value: string | null): value is string {
  return !!value && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
}

export function shiftMonth(month: string, by: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7);
}

/** The days of whole weeks, Monday to Sunday, that contain this month. */
export function monthDays(month: string): string[] {
  const first = asUtc(`${month}-01`);
  const last = asUtc(`${shiftMonth(month, 1)}-01`) - DAY_MS;
  const sinceMonday = (time: number) => (new Date(time).getUTCDay() + 6) % 7;
  const start = first - sinceMonday(first) * DAY_MS;
  const end = last + (6 - sinceMonday(last)) * DAY_MS;
  return Array.from({ length: (end - start) / DAY_MS + 1 }, (_, number) => asDay(start + number * DAY_MS));
}

/** When this day begins in the zone. Some zones change their clocks at midnight, which then does not exist. */
export function startOfDay(zone: string, day: string): Date {
  const midnight = `${day}T00:00`;
  const [moment] = momentsAt(zone, midnight);
  return moment ?? momentsAt(zone, nextClockTime(zone, midnight)!)[0];
}

export const dayAfter = (day: string) => asDay(asUtc(day) + DAY_MS);

/** The name of a day or month, which has no zone of its own. */
export function formatDay(day: string, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' }).format(asUtc(day));
}
