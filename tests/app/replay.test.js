import { expect, test } from 'bun:test';
import { addDays, daysBetween, eventDays, replayRange, upTo, windowOf } from '../../src/replay.js';
import seed from '../db/fixtures/seed.json';

const of = (y) => seed.ledger.filter((e) => e.y === y);

test('the range follows the budget year, not the calendar', () => {
  expect(replayRange(of(2026), 2026, 'OPEN', '2026-12-28')).toEqual({ start: '2026-01-01', end: '2026-12-28' });
  // Amounts for 2027 were set in December 2026.
  expect(replayRange(of(2027), 2027, 'OPEN', '2026-12-28')).toEqual({ start: '2026-12-01', end: '2026-12-28' });
  // Actuals of 2026 can still arrive in 2027.
  expect(replayRange(of(2026), 2026, 'CLOSING', '2027-02-03').end).toBe('2027-02-03');
  expect(replayRange(of(2025), 2025, 'CLOSED', '2026-12-28')).toEqual({ start: '2025-01-01', end: '2025-12-31' });
  expect(replayRange([{ at: '2026-01-15 09:00' }], 2025, 'CLOSED', '2026-12-28').end).toBe('2026-01-15');
  expect(replayRange([], 2028, 'OPEN', '2026-12-28')).toEqual({ start: '2026-12-28', end: '2026-12-28' });
});

test('a day includes everything up to its end', () => {
  const l = [{ at: '2026-03-01 00:00' }, { at: '2026-03-01 23:59' }, { at: '2026-03-02 00:00' }];
  expect(upTo(l, '2026-02-28').length).toBe(0);
  expect(upTo(l, '2026-03-01').length).toBe(2);
  expect(upTo(l, '2026-03-02').length).toBe(3);
  expect(eventDays(l)).toEqual(['2026-03-01', '2026-03-02']);
});

test('days cross months and leap years', () => {
  expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
  expect(daysBetween('2026-01-01', '2026-12-28')).toBe(361);
});

test('the sample data never has a negative balance on any day', () => {
  for (const y of [2025, 2026, 2027])
    for (const day of eventDays(of(y)))
      for (const b of seed.budgets) {
        const sum = (...t) =>
          upTo(of(y), day)
            .filter((e) => e.b === b.id && t.includes(e.t))
            .reduce((a, e) => a + e.amt, 0);
        const reserved = sum('RESERVE') - sum('RELEASE', 'CONSUME'),
          available = sum('ALLOCATE', 'ADJUST', 'TRANSFER_IN') - sum('TRANSFER_OUT') - reserved - sum('CONSUME');
        expect([b.name, day, reserved >= 0, available >= 0]).toEqual([b.name, day, true, true]);
      }
});

test('the window stays inside the range and always holds the selected day', () => {
  const all = { start: '2026-01-01', end: '2026-12-28' };
  expect(windowOf(all, 0, '', '2026-05-01')).toEqual(all);
  expect(windowOf({ start: '2026-12-01', end: '2026-12-28' }, 30, '', '2026-12-05')).toEqual({ start: '2026-12-01', end: '2026-12-28' });
  expect(windowOf(all, 7, '', '2026-12-28')).toEqual({ start: '2026-12-22', end: '2026-12-28' });
  // Dragging inside the window does not move it.
  expect(windowOf(all, 7, '2026-08-10', '2026-08-16')).toEqual({ start: '2026-08-10', end: '2026-08-16' });
  // A day outside moves it.
  expect(windowOf(all, 7, '2026-08-10', '2026-08-17')).toEqual({ start: '2026-08-14', end: '2026-08-20' });
  expect(windowOf(all, 7, '2026-08-10', '2026-01-02').start).toBe('2026-01-01');
});
