import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SYS } from './config.ts';
import { formatDateBR, minuteKey, nowTimestamp, precisionOf, stamp, toTimestamp } from './dates.ts';

test('partial dates are filled (month 01, day 01, 12:00) with their precision', () => {
  assert.deepEqual(toTimestamp('2021'), { value: '2021-01-01T12:00:00-03:00', precision: 'year' });
  assert.deepEqual(toTimestamp('2021-07'), { value: '2021-07-01T12:00:00-03:00', precision: 'month' });
  assert.deepEqual(toTimestamp('2021-07-15'), { value: '2021-07-15T12:00:00-03:00', precision: 'day' });
  assert.deepEqual(toTimestamp('2021-07-15T08:30:00-03:00'), { value: '2021-07-15T08:30:00-03:00' });
});

test('stamp() adds the precision extension only when the source was partial', () => {
  const partial = stamp('effectiveDateTime', '2021-07') as Record<string, any>;
  assert.equal(partial.effectiveDateTime, '2021-07-01T12:00:00-03:00');
  assert.deepEqual(partial._effectiveDateTime.extension, [{ url: SYS.datePrecision, valueCode: 'month' }]);
  assert.equal(precisionOf(partial, 'effectiveDateTime'), 'month');
  const exact = stamp('effectiveDateTime', '2026-12-09T14:05:00-03:00');
  assert.equal('_effectiveDateTime' in exact, false);
  assert.equal(precisionOf(exact, 'effectiveDateTime'), undefined);
});

test('now is São Paulo time truncated to the minute; key keeps the offset', () => {
  assert.equal(nowTimestamp(new Date('2026-12-09T17:05:42Z')), '2026-12-09T14:05:00-03:00');
  assert.equal(nowTimestamp(new Date('2026-12-10T01:30:00Z')), '2026-12-09T22:30:00-03:00');
  assert.equal(minuteKey('2026-12-09T14:05:00-03:00'), '2026-12-09T14:05-03:00');
});

test('display respects precision and never shows time', () => {
  assert.equal(formatDateBR('2021-01-01T12:00:00-03:00', 'year'), '2021');
  assert.equal(formatDateBR('2021-07-01T12:00:00-03:00', 'month'), '07/2021');
  assert.equal(formatDateBR('2021-07-15T12:00:00-03:00', 'day'), '15/07/2021');
  assert.equal(formatDateBR('2021-07-15T08:30:00-03:00'), '15/07/2021');
  assert.equal(formatDateBR('2021-07'), '07/2021'); // legacy partial value
  assert.equal(formatDateBR(undefined), '—');
});
