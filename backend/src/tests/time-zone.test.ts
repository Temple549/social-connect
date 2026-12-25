/** Clock times in named time zones, above all around the hours that clock changes skip or repeat. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clockTime, isTimeZone, momentsAt, nextClockTime } from '../contracts';

const moments = (zone: string, clock: string) => momentsAt(zone, clock).map((moment) => moment.toISOString());

test('an ordinary time is one moment, whatever zone this computer uses', () => {
  assert.deepEqual(moments('Africa/Lagos', '2027-01-12T09:00'), ['2027-01-12T08:00:00.000Z']);
  assert.deepEqual(moments('Asia/Kathmandu', '2027-06-01T09:00'), ['2027-06-01T03:15:00.000Z']);
  assert.deepEqual(moments('Pacific/Kiritimati', '2027-01-01T00:00'), ['2026-12-31T10:00:00.000Z']);
  assert.deepEqual(moments('Africa/Lagos', '2028-02-29T00:30'), ['2028-02-28T23:30:00.000Z']);
  assert.equal(clockTime('America/New_York', new Date('2027-01-01T04:59:00Z')), '2026-12-31T23:59');
  assert.equal(clockTime('Africa/Lagos', new Date('2026-12-31T23:00:00Z')), '2027-01-01T00:00');
});

test('a time that the clock change skips does not exist', () => {
  assert.deepEqual(moments('Europe/London', '2027-03-28T01:30'), []);
  assert.deepEqual(moments('America/New_York', '2027-03-14T02:30'), []);
  assert.deepEqual(moments('Australia/Lord_Howe', '2027-10-03T02:15'), [], 'this island moves by half an hour');
  assert.equal(nextClockTime('Europe/London', '2027-03-28T01:30'), '2027-03-28T02:00');
  assert.equal(nextClockTime('Australia/Lord_Howe', '2027-10-03T02:15'), '2027-10-03T02:30');
  assert.deepEqual(moments('Africa/Lagos', '2027-03-28T01:30').length, 1, 'Lagos has no clock changes');
});

test('a time that happens twice gives both moments, the first one first', () => {
  assert.deepEqual(moments('Europe/London', '2027-10-31T01:30'), ['2027-10-31T00:30:00.000Z', '2027-10-31T01:30:00.000Z']);
  assert.deepEqual(moments('America/New_York', '2027-11-07T01:30'), ['2027-11-07T05:30:00.000Z', '2027-11-07T06:30:00.000Z']);
});

test('something that is not a clock time gives nothing', () => {
  for (const value of ['', '2027-02-30T09:00', '2027-01-12T25:00', '2027-01-12', 'tomorrow', '2027-01-12T09:00Z']) {
    assert.deepEqual(momentsAt('Africa/Lagos', value), [], value);
  }
});

test('only names of zones are accepted, not fixed offsets', () => {
  for (const zone of ['Africa/Lagos', 'America/Argentina/Buenos_Aires', 'UTC']) assert.ok(isTimeZone(zone), zone);
  for (const zone of ['', '+01:00', 'GMT+1', 'Mars/Base', 'Africa/Lagos ', '__proto__', 7, null, undefined]) {
    assert.ok(!isTimeZone(zone), String(zone));
  }
});

test('going there and back agrees in every zone, around every clock change of 2027', () => {
  const day = 86_400_000;
  const zones = Intl.supportedValuesOf('timeZone');
  assert.ok(zones.length > 400);
  let changes = 0;
  for (const zone of zones) {
    const offsetOn = (moment: number) => Date.parse(`${clockTime(zone, new Date(moment))}Z`) - moment;
    const starts = [Date.UTC(2027, 5, 1)];
    let previous = offsetOn(Date.UTC(2027, 0, 1));
    for (let moment = Date.UTC(2027, 0, 2); moment <= Date.UTC(2028, 0, 1); moment += day) {
      const offset = offsetOn(moment);
      if (offset !== previous) starts.push(moment - day);
      previous = offset;
    }
    changes += starts.length - 1;
    for (const start of starts) {
      for (let moment = start - day / 4; moment <= start + day * 1.25; moment += 1_800_000) {
        const clock = clockTime(zone, new Date(moment));
        assert.ok(momentsAt(zone, clock).some((found) => found.getTime() === moment), `${zone} ${clock}`);
      }
    }
  }
  assert.ok(changes > 200, 'the changes were really found');
});
