import { expect, test } from 'bun:test';
import { checkBudgets } from '../../src/process.js';

const line = (b, price, qty = 1) => ({ item: 'x', b, qty, price });

test('a line within the budget shows what it can take', () => {
  expect(checkBudgets([line('a', 10000)], { a: 660000 })).toEqual({ lines: [{ amt: 10000, room: 660000, over: 0 }], budgets: [] });
});

test('lines on the same budget share what is available', () => {
  const r = checkBudgets([line('a', 60), line('b', 10), line('a', 30, 2)], { a: 100, b: 10 });
  expect(r.lines).toEqual([
    { amt: 60, room: 100, over: 0 },
    { amt: 10, room: 10, over: 0 },
    { amt: 60, room: 40, over: 20 },
  ]);
  expect(r.budgets).toEqual([{ b: 'a', amt: 120, av: 100, over: 20 }]);
});

test('a budget with nothing left is over by the full amount', () => {
  const r = checkBudgets([line('a', 50), line('a', 25)], { a: 0 });
  expect(r.lines.map((l) => l.over)).toEqual([50, 25]);
  expect(r.budgets).toEqual([{ b: 'a', amt: 75, av: 0, over: 75 }]);
});

test('a line without a budget is not checked', () => {
  expect(checkBudgets([line('', 50)], { a: 10 })).toEqual({ lines: [{ amt: 50, room: null, over: 0 }], budgets: [] });
});
