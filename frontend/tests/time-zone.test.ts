// This device is set to New York, so any use of the device's own zone shows up as a failure.
process.env.TZ = 'America/New_York';
import { describe, expect, it } from 'vitest';
import {
  allZones, chooseTime, dayIn, deviceZone, fieldsAt, formatDay, formatInZone, isMonth, monthDays, shiftMonth, startOfDay, suggestedFields, zoneName,
} from '@/lib/time-zone';

const LAGOS = 'Africa/Lagos';
const before = new Date('2026-12-01T00:00:00Z');
const chosen = (zone: string, date: string, time: string, now = before) => {
  const result = chooseTime(zone, { date, time }, now);
  return 'problem' in result ? result.problem : result.moment.toISOString();
};

it('runs on a device set to New York', () => {
  expect(new Date('2027-01-12T08:00:00Z').getHours()).toBe(3);
  expect(deviceZone()).toBe('America/New_York');
});

describe('Showing times', () => {
  it('uses the given zone, not the device', () => {
    expect(formatInZone(LAGOS, '2027-01-12T08:00:00Z', 'dateTime')).toBe('Jan 12, 2027, 9:00 AM');
    expect(formatInZone(LAGOS, '2026-12-31T23:30:00Z', 'date')).toBe('Jan 1, 2027');
    expect(formatInZone(LAGOS, '2027-01-12T08:00:00Z', 'dayTime')).toBe('Tue, Jan 12, 9:00 AM');
    expect(dayIn(LAGOS, '2026-12-31T23:30:00Z')).toBe('2027-01-01');
  });

  it('names zones by their city and lists them all', () => {
    expect([LAGOS, 'America/Argentina/Buenos_Aires', 'UTC'].map(zoneName)).toEqual(['Lagos', 'Buenos Aires', 'UTC']);
    const zones = allZones('Etc/GMT-1');
    expect(zones.length).toBeGreaterThan(400);
    expect(zones).toEqual(expect.arrayContaining([LAGOS, 'America/New_York', 'Etc/GMT-1']));
  });
});

describe('Choosing a time', () => {
  it('means the clock in the workspace, whatever the device says', () => {
    expect(chosen(LAGOS, '2027-01-12', '09:00')).toBe('2027-01-12T08:00:00.000Z');
    expect(fieldsAt(LAGOS, '2027-01-12T08:00:00Z')).toEqual({ date: '2027-01-12', time: '09:00' });
    // 02:30 on this day does not exist on this device, but does in Lagos
    expect(chosen(LAGOS, '2027-03-14', '02:30')).toBe('2027-03-14T01:30:00.000Z');
  });

  it('refuses a skipped time and says what is possible', () => {
    expect(chosen('Europe/London', '2027-03-28', '01:30')).toBe(
      'This time does not exist in London: the clocks go forward that day. The next possible time is 2:00 AM.'
    );
  });

  it('uses the first of two and says so', () => {
    const result = chooseTime('Europe/London', { date: '2027-10-31', time: '01:30' }, before);
    expect(result).toEqual({ moment: new Date('2027-10-31T00:30:00Z'), note: expect.stringMatching(/comes twice in London.*first one/) });
  });

  it('refuses the past and unfinished fields', () => {
    expect(chosen(LAGOS, '2026-11-30', '09:00')).toBe('Choose a time in the future.');
    expect(chosen(LAGOS, '2026-12-01', '01:00')).toBe('Choose a time in the future.');
    expect(chosen(LAGOS, '2026-12-01', '01:01')).toBe('2026-12-01T00:01:00.000Z');
    for (const [date, time] of [['', '09:00'], ['2027-01-12', ''], ['2027-02-30', '09:00']]) {
      expect(chosen(LAGOS, date, time)).toBe('Choose a date and a time.');
    }
  });

  it('suggests the next full hour that leaves enough time', () => {
    const at = (zone: string, now: string) => suggestedFields(zone, new Date(now));
    expect(at(LAGOS, '2027-01-12T08:05:00Z')).toEqual({ date: '2027-01-12', time: '10:00' });
    expect(at(LAGOS, '2027-01-12T08:50:00Z')).toEqual({ date: '2027-01-12', time: '10:00' });
    expect(at(LAGOS, '2027-01-12T08:55:00Z')).toEqual({ date: '2027-01-12', time: '11:00' });
    expect(at(LAGOS, '2027-01-12T22:30:00Z')).toEqual({ date: '2027-01-13', time: '00:00' });
    expect(at('Asia/Kathmandu', '2027-01-12T08:05:00Z')).toEqual({ date: '2027-01-12', time: '14:00' });
    expect('moment' in chooseTime(LAGOS, suggestedFields(LAGOS))).toBe(true);
  });
});

describe('Months', () => {
  it('are shown in whole weeks from Monday', () => {
    const january = monthDays('2027-01');
    expect([january.length, january[0], january.at(-1)]).toEqual([35, '2026-12-28', '2027-01-31']);
    expect(monthDays('2027-02')).toHaveLength(28);
    expect(monthDays('2027-08')).toHaveLength(42);
    expect(monthDays('2028-02')).toContain('2028-02-29');
    // Clock changes on this device must neither skip nor repeat a day
    for (const month of ['2027-03', '2027-11']) expect(new Set(monthDays(month)).size).toBe(monthDays(month).length);
  });

  it('move across years, and only real ones are accepted', () => {
    expect([shiftMonth('2026-12', 1), shiftMonth('2027-01', -1), shiftMonth('2027-01', 0)]).toEqual(['2027-01', '2026-12', '2027-01']);
    expect(['2027-01', '2027-13', '2027-1', '', null, '1999-01', '2027-01-01'].map(isMonth)).toEqual([true, false, false, false, false, false, false]);
    expect(formatDay('2027-01-12', { weekday: 'long', month: 'long', day: 'numeric' })).toBe('Tuesday, January 12');
  });

  it('begin and end at midnight in the zone, even where the clocks change at midnight', () => {
    expect(startOfDay(LAGOS, '2027-01-01').toISOString()).toBe('2026-12-31T23:00:00.000Z');
    const day = startOfDay('Africa/Cairo', '2027-04-30');
    expect(formatInZone('Africa/Cairo', day, 'dateTime')).toBe('Apr 30, 2027, 1:00 AM');
  });
});
