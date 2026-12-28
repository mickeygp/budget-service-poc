import { expect, test } from 'bun:test';
import { poolOf, poolTotals, splitCheck, splitNet } from '../../src/split.js';

const row = (o) => ({ name: 'A', src: 'Peak', gl: 'G', owners: [{ t: 'company', n: 'C' }], amt: 10, ...o });
const none = () => false;

test('checks every row and the total', () => {
  expect(splitCheck([row(), row({ name: 'B', amt: 20 })], 50, none)).toEqual({ errors: ['', ''], total: 30, left: 20, ok: true });
  expect(splitCheck([row({ name: ' ' })], 50, none).errors).toEqual(['Enter a budget name']);
  expect(splitCheck([row()], 50, () => true).errors).toEqual(['This name is already used in the company']);
  expect(splitCheck([row(), row({ name: ' a ' })], 50, none).errors).toEqual(['', 'This name is already used in this split']);
  expect(splitCheck([row({ gl: '' })], 50, none).errors).toEqual(['Select a G/L source and account']);
  expect(splitCheck([row({ owners: [] })], 50, none).errors).toEqual(['Add at least one owner']);
  expect(splitCheck([row({ amt: 0 })], 50, none).errors).toEqual(['Enter an amount']);
  expect(splitCheck([row({ amt: 51 })], 50, none)).toMatchObject({ left: -1, ok: false });
  expect(splitCheck([], 50, none).ok).toBe(false);
});

test('totals and origin of a split', () => {
  const splits = [
    { id: 'SPL-001', b: 'p', y: 2026, lines: [{ b: 'x', amt: 300 }] },
    { id: 'SPL-002', b: 'p', y: 2027, lines: [{ b: 'z', amt: 5 }] },
  ];
  expect(poolTotals({ av: 700 }, splits, 'p', 2026)).toEqual({ aside: 1000, split: 300, left: 700 });
  expect(poolOf(splits, 'x')).toEqual({ id: 'SPL-001', pool: 'p' });
  expect(poolOf(splits, 'p')).toBeNull();
});

test('splits move the yearly amount from the pool to the new budgets', () => {
  const splits = [
    {
      id: 'SPL-001',
      b: 'p',
      y: 2026,
      lines: [
        { b: 'x', amt: 300 },
        { b: 'z', amt: 5 },
      ],
    },
  ];
  expect(splitNet(splits, 'p', 2026)).toBe(-305);
  expect(splitNet(splits, 'x', 2026)).toBe(300);
  expect(splitNet(splits, 'x', 2027)).toBe(0);
  expect(splitNet(splits, 'other', 2026)).toBe(0);
});
